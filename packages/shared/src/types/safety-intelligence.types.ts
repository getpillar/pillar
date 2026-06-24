export interface SafetyRiskSnapshot {
  id: string;
  projectId: string;
  snapshotDate: Date;
  periodStart: Date;
  periodEnd: Date;
  totalIncidents: number;
  nearMissCount: number;
  firstAidCount: number;
  recordableCount: number;
  lostTimeCount: number;
  totalDaysLost: number;
  totalRestrictedDays: number;
  totalRecordableRate?: number | null;
  dartRate?: number | null;
  severityRate?: number | null;
  overallRiskScore: number;
  trendDirection: "improving" | "stable" | "deteriorating";
  riskFactors: RiskFactor[];
  recommendations: SafetyRecommendation[];
  subcontractorRisks: SubcontractorRisk[];
  weatherCorrelation: WeatherCorrelation;
}

export interface RiskFactor {
  factor: string;
  score: number;
  description: string;
}

export interface SafetyRecommendation {
  priority: "low" | "medium" | "high" | "critical";
  action: string;
  reason: string;
}

export interface SubcontractorRisk {
  subcontractorId: string;
  name: string;
  incidentCount: number;
  riskScore: number;
}

export interface WeatherCorrelation {
  highRiskWeather: string[];
  incidentsByWeather: Record<string, number>;
}

export interface SafetyDashboardSummary {
  currentRiskScore: number;
  trendDirection: string;
  incidentLast30Days: number;
  incidentLast90Days: number;
  trir: number | null;
  dart: number | null;
  topRiskFactors: RiskFactor[];
  recommendations: SafetyRecommendation[];
  standDownRecommended: boolean;
  standDownReason?: string;
}
