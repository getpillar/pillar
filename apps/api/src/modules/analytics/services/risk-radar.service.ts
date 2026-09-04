import { prisma, Prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { calculateRiskRadar } from "@/modules/analytics/domain/risk-radar.rules.js";

export const generateRiskRadar = async (
  projectId: string,
  tenantId: string,
) => {
  const now = new Date();

  // Fetch Risk Signals
  const overdueRFIs = await prisma.rFI.findMany({
    where: {
      projectId,
      tenantId,
      dueDate: { lt: now },
      status: { notIn: ["closed", "void", "answered"] },
    },
  });

  const failedInspections = await prisma.inspection.findMany({
    where: {
      projectId,
      tenantId,
      result: "failed",
      status: { not: "closed" },
    },
  });

  const overduePOs = await prisma.purchaseOrder.findMany({
    where: {
      projectId,
      tenantId,
      expectedDelivery: { lt: now },
      status: { notIn: ["delivered", "closed", "void"] },
    },
  });

  const overBudgetItems = await prisma.budgetItem.findMany({
    where: {
      projectId,
      tenantId,
      // Assuming a simplistic check: if estimatedCost > some threshold, but here we just check cost overruns in a real system.
      // For this skeleton, we fetch items marked as "over_budget" status or where spent > estimated.
      status: "over_budget",
    },
  });

  const recentSafetyIncidents = await prisma.safetyIncident.findMany({
    where: {
      projectId,
      tenantId,
      incidentDate: { gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) }, // Last 30 days
    },
  });

  const expiredCompliance = await prisma.insuranceCertificate.findMany({
    where: {
      tenantId,
      expirationDate: { lt: now },
      status: { not: "archived" },
      // Ideally joined via subcontractors on this project
    },
  });

  const inputs = {
    overdueRfisCount: overdueRFIs.length,
    failedInspectionsCount: failedInspections.length,
    overduePOsCount: overduePOs.length,
    overBudgetItemsCount: overBudgetItems.length,
    recentSafetyIncidentsCount: recentSafetyIncidents.length,
    expiredComplianceCount: expiredCompliance.length,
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
