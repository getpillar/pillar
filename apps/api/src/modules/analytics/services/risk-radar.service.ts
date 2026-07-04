import { prisma, Prisma } from "@pillar/database";
import type { ActiveRisk, RiskRecommendation } from "@pillar/shared";

export const generateRiskRadar = async (
  projectId: string,
  tenantId: string,
) => {
  const now = new Date();

  const activeRisks: ActiveRisk[] = [];
  const recommendations: RiskRecommendation[] = [];

  let scheduleRiskScore = 0;
  let qualityRiskScore = 0;
  let financialRiskScore = 0;
  let safetyRiskScore = 0;
  let complianceRiskScore = 0;

  // Check Overdue RFIs (Schedule Risk)
  const overdueRFIs = await prisma.rFI.findMany({
    where: {
      projectId,
      tenantId,
      status: { notIn: ["closed", "resolved"] },
      dateRequired: { lt: now },
    },
  });

  if (overdueRFIs.length > 0) {
    const impact = Math.min(overdueRFIs.length * 10, 100);
    scheduleRiskScore += impact;
    activeRisks.push({
      category: "schedule",
      description: `${overdueRFIs.length} overdue RFIs blocking progress.`,
      severity: overdueRFIs.length > 5 ? "critical" : "high",
      impactScore: impact,
    });
    recommendations.push({
      action: "Escalate Overdue RFIs",
      rationale:
        "Overdue RFIs are the leading indicator of schedule slip. Immediate design team escalation required.",
    });
  }

  // Check Failed Inspections (Quality Risk)
  const failedInspections = await prisma.inspection.findMany({
    where: {
      projectId,
      tenantId,
      status: "failed", // Assuming 'failed' means needs reinspection
    },
  });

  if (failedInspections.length > 0) {
    const impact = Math.min(failedInspections.length * 20, 100);
    qualityRiskScore += impact;
    activeRisks.push({
      category: "quality",
      description: `${failedInspections.length} failed inspections without reinspection.`,
      severity: failedInspections.length > 2 ? "critical" : "high",
      impactScore: impact,
    });
    recommendations.push({
      action: "Schedule Immediate Reinspections",
      rationale: "Unresolved failed inspections can cause stop-work orders.",
    });
  }

  // Check Overdue POs (Schedule/Financial Risk)
  const overduePOs = await prisma.purchaseOrder.findMany({
    where: {
      projectId,
      tenantId,
      status: { notIn: ["received", "closed", "void"] },
      requiredByDate: { lt: now },
    },
  });

  if (overduePOs.length > 0) {
    const impact = Math.min(overduePOs.length * 15, 100);
    scheduleRiskScore += impact / 2;
    financialRiskScore += impact / 2;
    activeRisks.push({
      category: "financial",
      description: `${overduePOs.length} purchase orders past required delivery date.`,
      severity: "medium",
      impactScore: impact,
    });
    recommendations.push({
      action: "Expedite Material Delivery",
      rationale: "Delayed PO deliveries will cause idle labor costs.",
    });
  }

  // Budget Overruns (Financial Risk)
  const allBudgetItems = await prisma.budgetItem.findMany({
    where: {
      projectId,
      tenantId,
    },
  });

  const overBudgetItems = allBudgetItems.filter(
    (item) => Number(item.actualCost) > Number(item.estimatedCost),
  );

  if (overBudgetItems.length > 0) {
    const impact = Math.min(overBudgetItems.length * 15, 100);
    financialRiskScore += impact;
    activeRisks.push({
      category: "financial",
      description: `${overBudgetItems.length} budget line items are over their estimated cost.`,
      severity: overBudgetItems.length > 3 ? "high" : "medium",
      impactScore: impact,
    });
  }

  // Safety Incidents (Safety Risk)
  const recentSafetyIncidents = await prisma.safetyIncident.findMany({
    where: {
      projectId,
      tenantId,
      createdAt: { gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) }, // Last 30 days
    },
  });

  if (recentSafetyIncidents.length > 0) {
    const impact = Math.min(recentSafetyIncidents.length * 25, 100);
    safetyRiskScore += impact;
    activeRisks.push({
      category: "safety",
      description: `${recentSafetyIncidents.length} safety incidents reported in the last 30 days.`,
      severity: recentSafetyIncidents.length >= 2 ? "critical" : "high",
      impactScore: impact,
    });
    recommendations.push({
      action: "Hold Stand-Down Safety Meeting",
      rationale:
        "An upward trend in safety incidents predicts a severe lost-time incident is imminent.",
    });
  }

  // Expired Compliance Alerts (Compliance Risk)
  const expiredCompliance = await prisma.complianceAlert.findMany({
    where: {
      projectId,
      tenantId,
      expirationDate: { lt: now },
    },
  });

  if (expiredCompliance.length > 0) {
    const impact = Math.min(expiredCompliance.length * 30, 100);
    complianceRiskScore += impact;
    activeRisks.push({
      category: "compliance",
      description: `${expiredCompliance.length} compliance items (insurance, certs) have expired.`,
      severity: "critical",
      impactScore: impact,
    });
    recommendations.push({
      action: "Suspend Non-Compliant Subcontractors",
      rationale:
        "Expired insurance exposes the GC to unlimited liability in the event of an incident.",
    });
  }

  // Normalize scores
  scheduleRiskScore = Math.min(scheduleRiskScore, 100);
  financialRiskScore = Math.min(financialRiskScore, 100);
  safetyRiskScore = Math.min(safetyRiskScore, 100);
  qualityRiskScore = Math.min(qualityRiskScore, 100);
  complianceRiskScore = Math.min(complianceRiskScore, 100);

  const overallScore =
    (scheduleRiskScore +
      financialRiskScore +
      safetyRiskScore +
      qualityRiskScore +
      complianceRiskScore) /
    5;

  const trendDirection =
    overallScore > 50
      ? "deteriorating"
      : overallScore < 20
        ? "improving"
        : "stable";

  // Save to DB
  const riskScore = await prisma.projectRiskScore.create({
    data: {
      tenantId,
      projectId,
      snapshotDate: now,
      overallScore,
      trendDirection,
      scheduleRiskScore,
      financialRiskScore,
      safetyRiskScore,
      qualityRiskScore,
      complianceRiskScore,
      activeRisks: activeRisks as unknown as Prisma.InputJsonValue,
      recommendations: recommendations as unknown as Prisma.InputJsonValue,
    },
  });

  return riskScore;
};

export const getLatestRiskRadar = async (
  projectId: string,
  tenantId: string,
) => {
  return prisma.projectRiskScore.findFirst({
    where: { projectId, tenantId },
    orderBy: { snapshotDate: "desc" },
  });
};
