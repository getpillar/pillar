import { prisma, Prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { calculateRiskRadar } from "@/modules/analytics/domain/risk-radar.rules.js";

export const generateRiskRadar = async (
  projectId: string,
  tenantId: string,
) => {
  const now = new Date();

  // Fetch Risk Signals (efficient parallel count queries avoiding full-row overfetching)
  const [
    overdueRfisCount,
    failedInspectionsCount,
    overduePOsCount,
    overBudgetItemsCount,
    recentSafetyIncidentsCount,
    expiredComplianceCount,
  ] = await Promise.all([
    prisma.rFI.count({
      where: {
        projectId,
        tenantId,
        dateRequired: { lt: now },
        status: { notIn: ["closed", "void", "answered"] },
      },
    }),
    prisma.inspection.count({
      where: {
        projectId,
        tenantId,
        result: "failed",
        status: { not: "closed" },
      },
    }),
    prisma.purchaseOrder.count({
      where: {
        projectId,
        tenantId,
        expectedDelivery: { lt: now },
        status: { notIn: ["delivered", "closed", "void"] },
      },
    }),
    prisma.budgetItem.count({
      where: {
        projectId,
        tenantId,
        status: "over_budget",
      },
    }),
    prisma.safetyIncident.count({
      where: {
        projectId,
        tenantId,
        incidentDate: {
          gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
        }, // Last 30 days
      },
    }),
    prisma.insuranceCertificate.count({
      where: {
        tenantId,
        expirationDate: { lt: now },
        status: { not: "archived" },
      },
    }),
  ]);

  const inputs = {
    overdueRfisCount,
    failedInspectionsCount,
    overduePOsCount,
    overBudgetItemsCount,
    recentSafetyIncidentsCount,
    expiredComplianceCount,
  };

  const result = calculateRiskRadar(inputs);

  // Save to DB
  const riskScore = await prisma.projectRiskScore.create({
    data: {
      tenantId,
      projectId,
      snapshotDate: now,
      ...result,
      // TYPE-CAST-REASON: Prisma JSON field requires InputJsonValue cast
      activeRisks: result.activeRisks as unknown as Prisma.InputJsonValue,
      // TYPE-CAST-REASON: Prisma JSON field requires InputJsonValue cast
      recommendations:
        result.recommendations as unknown as Prisma.InputJsonValue,
    },
  });

  await cacheService.set(
    `analytics:${tenantId}:${projectId}:risk-radar`,
    riskScore,
    300,
  );

  return riskScore;
};

export const getLatestRiskRadar = async (
  projectId: string,
  tenantId: string,
) => {
  const cacheKey = `analytics:${tenantId}:${projectId}:risk-radar`;
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return cached;
  }

  const riskScore = await prisma.projectRiskScore.findFirst({
    where: { projectId, tenantId },
    orderBy: { snapshotDate: "desc" },
  });

  if (riskScore) {
    await cacheService.set(cacheKey, riskScore, 300);
  }

  return riskScore;
};
