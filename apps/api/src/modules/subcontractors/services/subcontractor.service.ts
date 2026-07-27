import { prisma } from "@pillar/database";
import crypto from "node:crypto";
import { serverConfig } from "@pillar/config";
import { hashToken } from "@/common/utils/token.util.js";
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
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
  };

  await cacheService.set(cacheKey, result, 60);

  return result;
};

export const getSubcontractorById = async (id: string, tenantId: string) => {
  const subcontractor = await prisma.subcontractor.findFirst({
    where: { id, tenantId },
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
  companyName: string;
  [key: string]: unknown;
}) => {
  const { tenantId, ...body } = params;

  const subcontractor = await prisma.subcontractor.create({
    data: {
      ...body,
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

  return { data: subcontractor };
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
  const result = await prisma.subcontractor.deleteMany({
    where: { id, tenantId },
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
        isActive: true,
        insuranceExpiry: { lte: thirtyDaysFromNow },
      },
      select: { id: true, companyName: true, insuranceExpiry: true },
      orderBy: { insuranceExpiry: "asc" },
    }),
    prisma.subcontractor.findMany({
      where: {
        tenantId,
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
    where: { id: subId, tenantId },
  });

  if (!subcontractor) {
    return { error: "NOT_FOUND" };
  }

  const accessToken = crypto.randomBytes(32).toString("hex");

  await prisma.subcontractor.updateMany({
    where: { id: subId, tenantId },
    data: {
      portalSecretHash: hashToken(accessToken),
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
