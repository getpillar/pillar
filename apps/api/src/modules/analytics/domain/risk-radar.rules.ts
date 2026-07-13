import type { ActiveRisk, RiskRecommendation } from "@pillar/shared";

export interface RiskRadarInputs {
  overdueRfisCount: number;
  failedInspectionsCount: number;
  overduePOsCount: number;
  overBudgetItemsCount: number;
  recentSafetyIncidentsCount: number;
  expiredComplianceCount: number;
}

export interface RiskRadarResult {
  scheduleRiskScore: number;
  qualityRiskScore: number;
  financialRiskScore: number;
  safetyRiskScore: number;
  complianceRiskScore: number;
  overallScore: number;
  trendDirection: string;
  activeRisks: ActiveRisk[];
  recommendations: RiskRecommendation[];
}

export const calculateRiskRadar = (
  inputs: RiskRadarInputs,
): RiskRadarResult => {
  const {
    overdueRfisCount,
    failedInspectionsCount,
    overduePOsCount,
    overBudgetItemsCount,
    recentSafetyIncidentsCount,
    expiredComplianceCount,
  } = inputs;

  const activeRisks: ActiveRisk[] = [];
  const recommendations: RiskRecommendation[] = [];

  let scheduleRiskScore = 0;
  let qualityRiskScore = 0;
  let financialRiskScore = 0;
  let safetyRiskScore = 0;
  let complianceRiskScore = 0;

  // Check Overdue RFIs (Schedule Risk)
  if (overdueRfisCount > 0) {
    const impact = Math.min(overdueRfisCount * 10, 100);
    scheduleRiskScore += impact;
    activeRisks.push({
      category: "schedule",
      description: `${overdueRfisCount} overdue RFIs blocking progress.`,
      severity: overdueRfisCount > 5 ? "critical" : "high",
      impactScore: impact,
    });
    recommendations.push({
      action: "Escalate Overdue RFIs",
      rationale:
        "Overdue RFIs are the leading indicator of schedule slip. Immediate design team escalation required.",
    });
  }

  // Check Failed Inspections (Quality Risk)
  if (failedInspectionsCount > 0) {
    const impact = Math.min(failedInspectionsCount * 20, 100);
    qualityRiskScore += impact;
    activeRisks.push({
      category: "quality",
      description: `${failedInspectionsCount} failed inspections without reinspection.`,
      severity: failedInspectionsCount > 2 ? "critical" : "high",
      impactScore: impact,
    });
    recommendations.push({
      action: "Schedule Immediate Reinspections",
      rationale: "Unresolved failed inspections can cause stop-work orders.",
    });
  }

  // Check Overdue POs (Schedule/Financial Risk)
  if (overduePOsCount > 0) {
    const impact = Math.min(overduePOsCount * 15, 100);
    scheduleRiskScore += impact / 2;
    financialRiskScore += impact / 2;
    activeRisks.push({
      category: "financial",
      description: `${overduePOsCount} purchase orders past required delivery date.`,
      severity: "medium",
      impactScore: impact,
    });
    recommendations.push({
      action: "Expedite Material Delivery",
      rationale: "Delayed PO deliveries will cause idle labor costs.",
    });
  }

  // Budget Overruns (Financial Risk)
  if (overBudgetItemsCount > 0) {
    const impact = Math.min(overBudgetItemsCount * 15, 100);
    financialRiskScore += impact;
    activeRisks.push({
      category: "financial",
      description: `${overBudgetItemsCount} budget line items are over their estimated cost.`,
      severity: overBudgetItemsCount > 3 ? "high" : "medium",
      impactScore: impact,
    });
  }

  // Safety Incidents (Safety Risk)
  if (recentSafetyIncidentsCount > 0) {
    const impact = Math.min(recentSafetyIncidentsCount * 25, 100);
    safetyRiskScore += impact;
    activeRisks.push({
      category: "safety",
      description: `${recentSafetyIncidentsCount} safety incidents reported in the last 30 days.`,
      severity: recentSafetyIncidentsCount >= 2 ? "critical" : "high",
      impactScore: impact,
    });
    recommendations.push({
      action: "Hold Stand-Down Safety Meeting",
      rationale:
        "An upward trend in safety incidents predicts a severe lost-time incident is imminent.",
    });
  }

  // Expired Compliance Alerts (Compliance Risk)
  if (expiredComplianceCount > 0) {
    const impact = Math.min(expiredComplianceCount * 30, 100);
    complianceRiskScore += impact;
    activeRisks.push({
      category: "compliance",
      description: `${expiredComplianceCount} compliance items (insurance, certs) have expired.`,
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

  return {
    scheduleRiskScore,
    qualityRiskScore,
    financialRiskScore,
    safetyRiskScore,
    complianceRiskScore,
    overallScore,
    trendDirection,
    activeRisks,
    recommendations,
  };
};
