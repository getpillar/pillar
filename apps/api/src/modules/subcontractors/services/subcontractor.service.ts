import { prisma } from "@pillar/database";
import crypto from "node:crypto";
import * as argon2 from "argon2";
import { serverConfig } from "@pillar/config";
import { cacheService } from "@/plugins/cache.plugin.js";

export const getSubcontractors = async (
  tenantId: string,
  query: {
    trade?: string;
    search?: string;
    active?: string;
    page: number;
    limit: number;
  },
) => {
  const { trade, search, active, page, limit } = query;

  const cacheKey = cacheService.generateListCacheKey(
    "subcontractors",
    tenantId,
    { trade, search, active, page, limit },
  );
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return cached as {
      data: { items: Record<string, unknown>[]; meta: Record<string, unknown> };
    };
  }

  const where = {
    tenantId,
    deletedAt: null,
    ...(trade && { trade }),
    ...(active !== undefined && { isActive: active === "true" }),
    ...(search && {
      OR: [
        { companyName: { contains: search, mode: "insensitive" as const } },
        { contactName: { contains: search, mode: "insensitive" as const } },
        { trade: { contains: search, mode: "insensitive" as const } },
      ],
    }),
  };

  const [subcontractors, total] = await Promise.all([
    prisma.subcontractor.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { companyName: "asc" },
      include: { _count: { select: { tasks: true } } },
    }),
    prisma.subcontractor.count({ where }),
  ]);

  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const enriched = subcontractors.map((sub) => ({
    ...sub,
    insuranceExpiring:
      sub.insuranceExpiry && sub.insuranceExpiry <= thirtyDaysFromNow,
    licenseExpiring:
      sub.licenseExpiry && sub.licenseExpiry <= thirtyDaysFromNow,
    insuranceExpired: sub.insuranceExpiry && sub.insuranceExpiry < now,
    licenseExpired: sub.licenseExpiry && sub.licenseExpiry < now,
    hasPortalAccess: sub.portalSecretHash !== null,
  }));

  const result = {
    data: {
      items: enriched,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
    items: enriched,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };

  await cacheService.set(cacheKey, result, 60);

  return result;
};

export const getSubcontractorById = async (id: string, tenantId: string) => {
  const subcontractor = await prisma.subcontractor.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      tasks: {
        select: {
          id: true,
          title: true,
          status: true,
          projectId: true,
          project: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
        where: { deletedAt: null },
      },
    },
  });

  if (!subcontractor) {
    return { error: "NOT_FOUND" };
  }

  const projectIds = [...new Set(subcontractor.tasks.map((t) => t.projectId))];

  return {
    data: {
      ...subcontractor,
      projectCount: projectIds.length,
      hasPortalAccess: subcontractor.portalSecretHash !== null,
    },
  };
};

export const createSubcontractor = async (params: {
  tenantId: string;
  companyName?: string;
  [key: string]: unknown;
}) => {
  const { tenantId, name, contactEmail, contactPhone, ...body } = params;

  const companyName = (body.companyName || name) as string;
  const rawEmail = (body.email || contactEmail) as string | undefined;
  const email = rawEmail && rawEmail.trim() ? rawEmail.trim() : undefined;
  const phone = (body.phone || contactPhone) as string | undefined;

  if (email) {
    const existing = await prisma.subcontractor.findFirst({
      where: {
        tenantId,
        email,
        deletedAt: null,
      },
    });

    if (existing) {
      return {
        error: "CONFLICT",
        message: "A subcontractor with this email already exists",
      };
    }
  }

  const subcontractor = await prisma.subcontractor.create({
    data: {
      ...body,
      companyName,
      email,
      phone,
      tenantId,
      licenseExpiry: body.licenseExpiry
        ? new Date(body.licenseExpiry as string)
        : undefined,
      insuranceExpiry: body.insuranceExpiry
        ? new Date(body.insuranceExpiry as string)
        : undefined,
    },
  });

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `subcontractors:${tenantId}:list:*`,
  );

  return {
    data: {
      ...subcontractor,
      name: subcontractor.companyName,
    },
  };
};

export const updateSubcontractor = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const result = await prisma.subcontractor.updateMany({
    where: { id, tenantId },
    data: {
      ...data,
      licenseExpiry:
        typeof data.licenseExpiry === "string"
          ? new Date(data.licenseExpiry)
          : undefined,
      insuranceExpiry:
        typeof data.insuranceExpiry === "string"
          ? new Date(data.insuranceExpiry)
          : undefined,
    },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.subcontractor.findFirst({
    where: { id, tenantId },
  });

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `subcontractors:${tenantId}:list:*`,
  );

  return { data: updated };
};

export const deleteSubcontractor = async (id: string, tenantId: string) => {
  const result = await prisma.subcontractor.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `subcontractors:${tenantId}:list:*`,
  );

  return { data: true };
};

export const getTradesList = async (tenantId: string) => {
  const trades = await prisma.subcontractor.groupBy({
    by: ["trade"],
    where: { tenantId },
    _count: true,
  });

  return {
    data: trades
      .filter((t) => t.trade)
      .map((t) => ({ trade: t.trade, count: t._count })),
  };
};

export const getExpiringCompliance = async (tenantId: string) => {
  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const [expiringInsurance, expiringLicense] = await Promise.all([
    prisma.subcontractor.findMany({
      where: {
        tenantId,
        deletedAt: null,
        isActive: true,
        insuranceExpiry: { lte: thirtyDaysFromNow },
      },
      select: { id: true, companyName: true, insuranceExpiry: true },
      orderBy: { insuranceExpiry: "asc" },
    }),
    prisma.subcontractor.findMany({
      where: {
        tenantId,
        deletedAt: null,
        isActive: true,
        licenseExpiry: { lte: thirtyDaysFromNow },
      },
      select: { id: true, companyName: true, licenseExpiry: true },
      orderBy: { licenseExpiry: "asc" },
    }),
  ]);

  return {
    data: {
      insurance: expiringInsurance.map((s) => ({
        ...s,
        daysRemaining: Math.ceil(
          (s.insuranceExpiry!.getTime() - now.getTime()) /
            (1000 * 60 * 60 * 24),
        ),
      })),
      license: expiringLicense.map((s) => ({
        ...s,
        daysRemaining: Math.ceil(
          (s.licenseExpiry!.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
        ),
      })),
    },
  };
};

export const enablePortalAccess = async (subId: string, tenantId: string) => {
  const subcontractor = await prisma.subcontractor.findFirst({
    where: { id: subId, tenantId, deletedAt: null },
  });

  if (!subcontractor) {
    return { error: "NOT_FOUND" };
  }

  const accessToken = crypto.randomBytes(32).toString("hex");
  const portalSecretHash = await argon2.hash(accessToken);

  await prisma.subcontractor.updateMany({
    where: { id: subId, tenantId },
    data: {
      portalSecretHash,
    },
  });

  const portalUrl = `${serverConfig.frontendUrl}/sub-portal`;

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `subcontractors:${tenantId}:list:*`,
  );

  return { data: { accessToken, portalUrl } };
};

export const disablePortalAccess = async (subId: string, tenantId: string) => {
  const result = await prisma.subcontractor.updateMany({
    where: { id: subId, tenantId },
    data: { portalSecretHash: null },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  await cacheService.invalidateByTenantAndPattern(
    tenantId,
    `subcontractors:${tenantId}:list:*`,
  );

  return { data: true };
};

export const calculateSubcontractorPrequalScore = (params: {
  emrRating: number;
  safetyIncidentsCount: number;
  workingCapital: number;
  singleProjectBondingLimit: number;
  aggregateBondingLimit?: number;
  yearsInBusiness?: number;
}) => {
  const {
    emrRating,
    safetyIncidentsCount,
    workingCapital,
    singleProjectBondingLimit,
  } = params;

  // 1. EMR Rating Score (30 pts max)
  let emrScore = 0;
  if (emrRating <= 0.8) emrScore = 30;
  else if (emrRating <= 1.0) emrScore = 25;
  else if (emrRating <= 1.2) emrScore = 15;
  else emrScore = 0;

  // 2. Safety History Score (25 pts max)
  let safetyScore = 0;
  if (safetyIncidentsCount === 0) safetyScore = 25;
  else if (safetyIncidentsCount === 1) safetyScore = 15;
  else if (safetyIncidentsCount === 2) safetyScore = 5;
  else safetyScore = 0;

  // 3. Financial Capacity Score (25 pts max)
  let financialScore = 0;
  if (workingCapital >= 500000) financialScore = 25;
  else if (workingCapital >= 250000) financialScore = 20;
  else if (workingCapital >= 100000) financialScore = 15;
  else financialScore = 5;

  // 4. Bonding Limit Score (20 pts max)
  let bondingScore = 0;
  if (singleProjectBondingLimit >= 1000000) bondingScore = 20;
  else if (singleProjectBondingLimit >= 500000) bondingScore = 15;
  else if (singleProjectBondingLimit >= 100000) bondingScore = 10;
  else bondingScore = 5;

  const totalScore = emrScore + safetyScore + financialScore + bondingScore;
  let status: "APPROVED" | "CONDITIONAL" | "REJECTED" = "REJECTED";
  if (totalScore >= 70) status = "APPROVED";
  else if (totalScore >= 50) status = "CONDITIONAL";

  return {
    score: totalScore,
    status,
    breakdown: {
      emrScore,
      safetyScore,
      financialScore,
      bondingScore,
    },
  };
};

export const savePrequalificationData = async (
  subId: string,
  tenantId: string,
  payload: {
    emrRating: number;
    safetyIncidentsCount: number;
    workingCapital: number;
    singleProjectBondingLimit: number;
    aggregateBondingLimit?: number;
    yearsInBusiness?: number;
  },
) => {
  const sub = await prisma.subcontractor.findFirst({
    where: { id: subId, tenantId, deletedAt: null },
  });

  if (!sub) {
    return { error: "NOT_FOUND" };
  }

  const result = calculateSubcontractorPrequalScore(payload);
  const ratingOutOfFive = Number((result.score / 20).toFixed(2));

  await prisma.subcontractor.update({
    where: { id: subId },
    data: {
      rating: ratingOutOfFive,
      notes:
        `[Prequalification Score: ${result.score}/100 - Status: ${result.status}]\n` +
        `EMR: ${payload.emrRating}, Safety Incidents: ${payload.safetyIncidentsCount}, Working Cap: $${payload.workingCapital}, Single Bonding Limit: $${payload.singleProjectBondingLimit}\n` +
        (sub.notes || ""),
    },
  });

  return { data: { ...result, ratingOutOfFive } };
};

export const getPrequalificationStatus = async (
  subId: string,
  tenantId: string,
) => {
  const sub = await prisma.subcontractor.findFirst({
    where: { id: subId, tenantId, deletedAt: null },
  });

  if (!sub) {
    return { error: "NOT_FOUND" };
  }

  const score = sub.rating ? Math.round(Number(sub.rating) * 20) : 0;
  let status: "APPROVED" | "CONDITIONAL" | "REJECTED" = "REJECTED";
  if (score >= 70) status = "APPROVED";
  else if (score >= 50) status = "CONDITIONAL";

  return {
    data: {
      subcontractorId: subId,
      companyName: sub.companyName,
      score,
      status,
      rating: Number(sub.rating || 0),
    },
  };
};

export const getVendorScorecard = async (subId: string, tenantId: string) => {
  const sub = await prisma.subcontractor.findFirst({
    where: { id: subId, tenantId, deletedAt: null },
    include: {
      tasks: { select: { status: true }, where: { deletedAt: null } },
      inspections: { select: { status: true }, where: { deletedAt: null } },
      safetyIncidents: { select: { status: true }, where: { deletedAt: null } },
    },
  });

  if (!sub) {
    return { error: "NOT_FOUND" };
  }

  const totalInspections = sub.inspections.length;
  const passedInspections = sub.inspections.filter(
    (i) => i.status === "passed",
  ).length;
  const inspectionPassRate =
    totalInspections > 0
      ? Math.round((passedInspections / totalInspections) * 100)
      : 100;

  const openSafetyIncidents = sub.safetyIncidents.filter(
    (s) => s.status !== "resolved",
  ).length;

  const now = new Date();
  const insuranceValid = Boolean(
    sub.insuranceExpiry && sub.insuranceExpiry >= now,
  );
  const licenseValid = Boolean(sub.licenseExpiry && sub.licenseExpiry >= now);

  const prequalScore = sub.rating ? Math.round(Number(sub.rating) * 20) : 0;
  let prequalificationStatus: "APPROVED" | "CONDITIONAL" | "REJECTED" =
    "REJECTED";
  if (prequalScore >= 70) prequalificationStatus = "APPROVED";
  else if (prequalScore >= 50) prequalificationStatus = "CONDITIONAL";

  return {
    data: {
      subcontractorId: subId,
      companyName: sub.companyName,
      trade: sub.trade,
      overallRating: Number(sub.rating || 0),
      completedJobsCount: sub.completedJobs,
      onTimePercent: Number(sub.onTimePercent || 100),
      inspectionPassRate,
      openSafetyIncidents,
      complianceStatus: {
        insuranceValid,
        licenseValid,
        prequalificationStatus,
      },
    },
  };
};
