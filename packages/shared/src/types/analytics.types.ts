export interface ProjectForecast {
  id: string;
  tenantId: string;
  projectId: string;
  snapshotDate: string; // ISO DateTime

  predictedEndDate: string; // ISO Date
  p50Date: string; // ISO Date
  p80Date: string; // ISO Date
  p95Date: string; // ISO Date

  predictedCostAtCompletion: string | number; // Decimal serialized as string or number
  scheduleRiskScore: string | number; // Decimal serialized as string or number

  topFactors: ForecastFactor[];
  trendDirection: "improving" | "stable" | "deteriorating";

  createdAt: string;
  updatedAt: string;
}

export interface ForecastFactor {
  factor: string;
  impact: "low" | "medium" | "high" | "critical";
  description?: string;
}

export interface AnalyticsProjectSummary {
  id: string;
  name: string;
  status: string;
  budget: number;
  estimated: number;
  actual: number;
  variance: number;
  utilization: number;
  taskCount: number;
}

export interface SubcontractorAnalyticsStats {
  id: string;
  companyName: string;
  trade: string;
  rating: number;
  completedJobs: number;
  totalTasksAssigned: number;
  taskCompletionPercent: number;
  onTimePercent: number;
}
