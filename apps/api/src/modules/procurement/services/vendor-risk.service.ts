import { prisma } from "@pillar/database";
import {
  computeVendorScoreRule,
  calculateProjectConcentrationRisk,
} from "@/modules/procurement/domain/vendor-risk.rules.js";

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
    weight: typeof l.weight === "number" ? l.weight : l.weight.toNumber(),
    loggedAt: l.loggedAt,
  }));

  return computeVendorScoreRule(formattedLogs);
};

export const getLeaderboard = async (tenantId: string) => {
  const vendors = await prisma.vendor.findMany({
    where: { tenantId, isActive: true, deletedAt: null },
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
      _count: { select: { performanceLogs: true } },
    },
    orderBy: { overallScore: "desc" },
  });

  const leaderboard = vendors.map((v) => ({
    vendorId: v.id,
    companyName: v.companyName,
    category: v.category,
    overallScore: v.overallScore ? Number(v.overallScore) : 50,
    deliveryScore: v.deliveryScore ? Number(v.deliveryScore) : null,
    qualityScore: v.qualityScore ? Number(v.qualityScore) : null,
    priceScore: v.priceScore ? Number(v.priceScore) : null,
    riskCategory:
      (v.riskCategory as "low" | "medium" | "high" | "critical") ?? "low",
    totalLogs: v._count.performanceLogs,
    lastScoredAt: v.lastScoredAt,
  }));

  return { data: leaderboard };
};

export const getVendorProfile = async (vendorId: string, tenantId: string) => {
  const vendor = await prisma.vendor.findFirst({
    where: { id: vendorId, tenantId, deletedAt: null },
    select: { id: true, companyName: true, category: true },
  });

  if (!vendor) {
    return { error: "NOT_FOUND" };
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

export const getVendorLogs = async (
  vendorId: string,
  tenantId: string,
  query: { page: number; limit: number; category?: string },
) => {
  const { page, limit, category } = query;

  const where = {
    vendorId,
    tenantId,
    deletedAt: null,
    ...(category ? { category } : {}),
  };

  const [logs, total] = await Promise.all([
    prisma.vendorPerformanceLog.findMany({
      where,
      orderBy: { loggedAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.vendorPerformanceLog.count({ where }),
  ]);

  return {
    data: logs,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

export const createVendorLog = async (params: {
  tenantId: string;
  vendorId: string;
  userId: string;
  [key: string]: unknown;
}) => {
  const { tenantId, vendorId, userId, ...body } = params;

  const vendor = await prisma.vendor.findFirst({
    where: { id: vendorId, tenantId, deletedAt: null },
  });
  if (!vendor) {
    return { error: "NOT_FOUND" };
  }

  const log = await prisma.vendorPerformanceLog.create({
    data: {
      tenantId,
      vendorId,
      purchaseOrderId: body.purchaseOrderId
        ? String(body.purchaseOrderId)
        : null,
      category: String(body.category),
      score: Number(body.score),
      weight: body.weight ? Number(body.weight) : 1,
      notes: body.notes ? String(body.notes) : null,
      daysVariance: body.daysVariance ? Number(body.daysVariance) : null,
      amountVariance: body.amountVariance ? Number(body.amountVariance) : null,
      loggedBy: userId,
    },
  });

  return { data: log };
};

export const recalculateVendorScore = async (
  vendorId: string,
  tenantId: string,
) => {
  const vendor = await prisma.vendor.findFirst({
    where: { id: vendorId, tenantId, deletedAt: null },
  });
  if (!vendor) {
    return { error: "NOT_FOUND" };
  }

  const scores = await computeVendorScore(vendorId, tenantId);

  const updated = await prisma.vendor.update({
    where: { id: vendorId },
    data: {
      deliveryScore: scores.deliveryScore,
      qualityScore: scores.qualityScore,
      priceScore: scores.priceScore,
      overallScore: scores.overall,
      riskCategory: scores.riskCategory,
      lastScoredAt: new Date(),
    },
  });

  return {
    data: { ...scores, vendorId, companyName: updated.companyName },
  };
};

export const getProjectConcentrationRisk = async (
  projectId: string,
  tenantId: string,
) => {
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
    totalAmount: po.totalAmount.toNumber(),
  }));

  return {
    data: calculateProjectConcentrationRisk(projectId, formattedPOs),
  };
};
