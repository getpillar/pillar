export interface ActiveRisk {
  category: "schedule" | "financial" | "safety" | "quality" | "compliance";
  description: string;
  severity: "low" | "medium" | "high" | "critical";
  impactScore: number;
}

export interface RiskRecommendation {
  action: string;
  rationale: string;
}

export interface ProjectRiskScore {
  id: string;
  tenantId: string;
  projectId: string;
  snapshotDate: Date | string;
  overallScore: number;
  trendDirection: "improving" | "stable" | "deteriorating";
  
  scheduleRiskScore: number;
  financialRiskScore: number;
  safetyRiskScore: number;
  qualityRiskScore: number;
  complianceRiskScore: number;

  activeRisks: ActiveRisk[];
  recommendations: RiskRecommendation[];
  createdAt: Date | string;
}
