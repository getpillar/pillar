import { prisma } from "@pillar/database";

interface ScoreEntry {
  score: number;
  weight: { toNumber: () => number } | number;
}

function weightedAvg(entries: ScoreEntry[]): number | null {
  if (entries.length === 0) return null;
  const total = entries.reduce((s, e) => {
    const w = typeof e.weight === "number" ? e.weight : e.weight.toNumber();
    return s + w;
  }, 0);
  if (total === 0) return null;
  const sum = entries.reduce((s, e) => {
    const w = typeof e.weight === "number" ? e.weight : e.weight.toNumber();
    return s + e.score * w;
  }, 0);
  return sum / total;
}

function riskCategory(overall: number): "low" | "medium" | "high" | "critical" {
  if (overall >= 80) return "low";
  if (overall >= 60) return "medium";
  if (overall >= 40) return "high";
  return "critical";
}

export const computeVendorScore = async (
  vendorId: string,
  tenantId: string,
) => {
  const logs = await prisma.vendorPerformanceLog.findMany({
    where: { vendorId, tenantId },
    orderBy: { loggedAt: "desc" },
  });

  const delivery = logs.filter((l) => l.category.startsWith("delivery_"));
  const quality = logs.filter((l) => l.category.startsWith("quality_"));
  const price = logs.filter((l) => l.category.startsWith("price_"));

  const deliveryScore = weightedAvg(delivery as ScoreEntry[]);
  const qualityScore = weightedAvg(quality as ScoreEntry[]);
  const priceScore = weightedAvg(price as ScoreEntry[]);

  const overall =
    (deliveryScore ?? 50) * 0.4 +
    (qualityScore ?? 50) * 0.35 +
    (priceScore ?? 50) * 0.25;

  return {
    deliveryScore,
    qualityScore,
    priceScore,
    overall,
    riskCategory: riskCategory(overall),
    totalLogs: logs.length,
    lastLoggedAt: logs[0]?.loggedAt ?? null,
  };
};

export const getLeaderboard = async (tenantId: string) => {
  const vendors = await prisma.vendor.findMany({
    where: { tenantId, isActive: true },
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
    where: { id: vendorId, tenantId },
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
    where: { id: vendorId, tenantId },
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
    where: { id: vendorId, tenantId },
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
    where: { projectId, tenantId, status: { notIn: ["void", "draft"] } },
    select: { vendorId: true, vendorName: true, totalAmount: true },
  });

  const vendorMap = new Map<
    string,
    {
      vendorId: string | null;
      vendorName: string | null;
      totalSpend: number;
      poCount: number;
    }
  >();

  for (const po of pos) {
    const key = po.vendorId ?? "__unassigned__";
    const existing = vendorMap.get(key) ?? {
      vendorId: po.vendorId,
      vendorName: po.vendorName,
      totalSpend: 0,
      poCount: 0,
    };
    existing.totalSpend += po.totalAmount.toNumber();
    existing.poCount += 1;
    vendorMap.set(key, existing);
  }

  const totalProjectSpend = Array.from(vendorMap.values()).reduce(
    (s, v) => s + v.totalSpend,
    0,
  );

  const vendors = Array.from(vendorMap.values()).map((v) => {
    const concentrationPct =
      totalProjectSpend > 0 ? (v.totalSpend / totalProjectSpend) * 100 : 0;
    return {
      ...v,
      concentrationPct: Math.round(concentrationPct * 10) / 10,
      isHighRisk: concentrationPct > 40,
    };
  });

  vendors.sort((a, b) => b.totalSpend - a.totalSpend);

  return {
    data: {
      projectId,
      totalProjectSpend,
      vendors,
      hasHighRisk: vendors.some((v) => v.isHighRisk),
    },
  };
};
