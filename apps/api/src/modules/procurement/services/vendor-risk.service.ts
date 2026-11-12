import { prisma } from "@pillar/database";
import {
  calculateProjectConcentrationRisk,
  computeVendorScoreRule,
} from "@/modules/procurement/domain/vendor-risk.rules.js";
import {
  buildPaginationMeta,
  normalizePagination,
  toFiniteNumber,
} from "@/modules/procurement/services/procurement.util.js";

/**
 * Computes live weighted performance scores from active vendor logs.
 */
export const computeVendorScore = async (
  vendorId: string,
  tenantId: string,
) => {
  const logs = await prisma.vendorPerformanceLog.findMany({
    where: { vendorId, tenantId, deletedAt: null },
    orderBy: { loggedAt: "desc" },
  });

  const formattedLogs = logs.map((l) => ({
    category: l.category,
    score: l.score,
    weight: toFiniteNumber(l.weight),
    loggedAt: l.loggedAt,
  }));

  return computeVendorScoreRule(formattedLogs);
};

/**
 * Lists tenant vendor risk scores with active log counts, filtering, and pagination.
 */
export const getLeaderboard = async (
  tenantId: string,
  query?: {
    page?: number;
    limit?: number;
    riskCategory?: string;
    category?: string;
    search?: string;
  },
) => {
  const { page, limit, skip } = normalizePagination(query);

  const where: Record<string, unknown> = {
    tenantId,
    isActive: true,
    deletedAt: null,
  };

  if (query?.riskCategory) {
    where.riskCategory = query.riskCategory;
  }

  if (query?.category?.trim()) {
    where.category = query.category.trim();
  }

  if (query?.search?.trim()) {
    where.companyName = { contains: query.search.trim(), mode: "insensitive" };
  }

  const [vendors, totalRaw] = await Promise.all([
    prisma.vendor.findMany({
      where,
      select: {
        id: true,
        companyName: true,
        category: true,
        overallScore: true,
        deliveryScore: true,
        qualityScore: true,
        priceScore: true,
        riskCategory: true,
        lastScoredAt: true,
        _count: {
          select: {
            performanceLogs: { where: { deletedAt: null } },
          },
        },
      },
      orderBy: { overallScore: "desc" },
      skip,
      take: limit,
    }),
    prisma.vendor.count({ where }),
  ]);

  const leaderboard = vendors.map((v) => ({
    vendorId: v.id,
    companyName: v.companyName,
    category: v.category,
    overallScore:
      v.overallScore !== null && v.overallScore !== undefined
        ? Number(v.overallScore)
        : 50,
    deliveryScore:
      v.deliveryScore !== null && v.deliveryScore !== undefined
        ? Number(v.deliveryScore)
        : null,
    qualityScore:
      v.qualityScore !== null && v.qualityScore !== undefined
        ? Number(v.qualityScore)
        : null,
    priceScore:
      v.priceScore !== null && v.priceScore !== undefined
        ? Number(v.priceScore)
        : null,
    riskCategory:
      (v.riskCategory as "low" | "medium" | "high" | "critical") ?? "low",
    totalLogs: v._count.performanceLogs,
    lastScoredAt: v.lastScoredAt,
  }));

  return {
    data: leaderboard,
    pagination: buildPaginationMeta(totalRaw, page, limit, leaderboard.length),
  };
};

/**
 * Fetches an active vendor's live computed risk profile within the tenant.
 */
export const getVendorProfile = async (vendorId: string, tenantId: string) => {
  const vendor = await prisma.vendor.findFirst({
    where: { id: vendorId, tenantId, deletedAt: null },
    select: { id: true, companyName: true, category: true },
  });

  if (!vendor) {
    return { error: "NOT_FOUND" as const };
  }

  const scores = await computeVendorScore(vendorId, tenantId);

  return {
    data: {
      vendorId: vendor.id,
      companyName: vendor.companyName,
      category: vendor.category,
      ...scores,
    },
  };
};

/**
 * Lists paginated performance logs for an active vendor in the tenant.
 */
export const getVendorLogs = async (
  vendorId: string,
  tenantId: string,
  query: { page: number; limit: number; category?: string },
) => {
  const vendor = await prisma.vendor.findFirst({
    where: { id: vendorId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!vendor) {
    return { error: "NOT_FOUND" as const };
  }

  const { category } = query;
  const { page, limit, skip } = normalizePagination(query);

  const where = {
    vendorId,
    tenantId,
    deletedAt: null,
    ...(category ? { category } : {}),
  };

  const [logs, totalRaw] = await Promise.all([
    prisma.vendorPerformanceLog.findMany({
      where,
      orderBy: { loggedAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.vendorPerformanceLog.count({ where }),
  ]);

  const pagination = buildPaginationMeta(totalRaw, page, limit, logs.length);

  return {
    data: logs,
    meta: pagination,
  };
};

/**
 * Logs a vendor performance event, preserving explicit zero variances and validating optional PO ownership.
 */
export const createVendorLog = async (params: {
  tenantId: string;
  vendorId: string;
  userId: string;
  purchaseOrderId?: string | null;
  category: string;
  score: number;
  weight?: number | null;
  notes?: string | null;
  daysVariance?: number | null;
  amountVariance?: number | null;
}) => {
  const { tenantId, vendorId, userId, ...body } = params;

  const vendor = await prisma.vendor.findFirst({
    where: { id: vendorId, tenantId, deletedAt: null },
    select: { id: true },
  });
  if (!vendor) {
    return { error: "NOT_FOUND" as const };
  }

  const purchaseOrderId = body.purchaseOrderId
    ? String(body.purchaseOrderId)
    : null;

  if (purchaseOrderId) {
    const po = await prisma.purchaseOrder.findFirst({
      where: { id: purchaseOrderId, tenantId, deletedAt: null },
      select: { id: true, vendorId: true },
    });

    if (!po) {
      return {
        error: "BAD_REQUEST" as const,
        message: "Referenced purchase order was not found in this tenant",
      };
    }

    if (po.vendorId !== vendorId) {
      return {
        error: "BAD_REQUEST" as const,
        message: "Referenced purchase order does not belong to this vendor",
      };
    }
  }

  const log = await prisma.vendorPerformanceLog.create({
    data: {
      tenantId,
      vendorId,
      purchaseOrderId,
      category: String(body.category),
      score: Number(body.score),
      weight:
        body.weight !== undefined && body.weight !== null
          ? Number(body.weight)
          : 1,
      notes:
        body.notes !== undefined && body.notes !== null
          ? String(body.notes)
          : null,
      daysVariance:
        body.daysVariance !== undefined && body.daysVariance !== null
          ? Number(body.daysVariance)
          : null,
      amountVariance:
        body.amountVariance !== undefined && body.amountVariance !== null
          ? Number(body.amountVariance)
          : null,
      loggedBy: userId,
    },
  });

  return { data: log };
};

/**
 * Recomputes and persists denormalized risk metrics on an active tenant-scoped vendor.
 */
export const recalculateVendorScore = async (
  vendorId: string,
  tenantId: string,
) => {
  const vendor = await prisma.vendor.findFirst({
    where: { id: vendorId, tenantId, deletedAt: null },
    select: { id: true, companyName: true },
  });
  if (!vendor) {
    return { error: "NOT_FOUND" as const };
  }

  const scores = await computeVendorScore(vendorId, tenantId);

  const updateResult = await prisma.vendor.updateMany({
    where: { id: vendorId, tenantId, deletedAt: null },
    data: {
      deliveryScore: scores.deliveryScore,
      qualityScore: scores.qualityScore,
      priceScore: scores.priceScore,
      overallScore: scores.overall,
      riskCategory: scores.riskCategory,
      lastScoredAt: new Date(),
    },
  });

  if (updateResult.count === 0) {
    return { error: "NOT_FOUND" as const };
  }

  return {
    data: { ...scores, vendorId, companyName: vendor.companyName },
  };
};

/**
 * Calculates vendor spend concentration for an active project with paginated vendor breakdown.
 */
export const getProjectConcentrationRisk = async (
  projectId: string,
  tenantId: string,
  query?: { page?: number; limit?: number },
) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const pos = await prisma.purchaseOrder.findMany({
    where: {
      projectId,
      tenantId,
      status: { notIn: ["void", "draft"] },
      deletedAt: null,
    },
    select: { vendorId: true, vendorName: true, totalAmount: true },
  });

  const formattedPOs = pos.map((po) => ({
    vendorId: po.vendorId,
    vendorName: po.vendorName,
    totalAmount: toFiniteNumber(po.totalAmount),
  }));

  const fullConcentration = calculateProjectConcentrationRisk(
    projectId,
    formattedPOs,
  );
  const { page, limit, skip } = normalizePagination(query);
  const paginatedVendors = fullConcentration.vendors.slice(skip, skip + limit);

  return {
    data: {
      ...fullConcentration,
      vendors: paginatedVendors,
    },
    pagination: buildPaginationMeta(
      fullConcentration.vendors.length,
      page,
      limit,
      paginatedVendors.length,
    ),
  };
};
