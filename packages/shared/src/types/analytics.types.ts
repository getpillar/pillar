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

export type EVMHealthStatus =
  | "HEALTHY"
  | "COST_OVERRUN"
  | "SCHEDULE_DELAY"
  | "CRITICAL";

export interface ProjectEVMMetrics {
  projectId: string;
  projectName: string;
  plannedProgressPercentage: number;
  actualProgressPercentage: number;
  budgetAtCompletion: number;
  plannedValue: number;
  earnedValue: number;
  actualCost: number;
  costVariance: number;
  scheduleVariance: number;
  costPerformanceIndex: number;
  schedulePerformanceIndex: number;
  estimateAtCompletion: number;
  varianceAtCompletion: number;
  toCompletePerformanceIndex: number;
  healthStatus: EVMHealthStatus;
}

export interface PortfolioEVMSummary {
  totalProjectsCount: number;
  totalBudgetAtCompletion: number;
  totalPlannedValue: number;
  totalEarnedValue: number;
  totalActualCost: number;
  overallCostVariance: number;
  overallScheduleVariance: number;
  overallCPI: number;
  overallSPI: number;
  healthCounts: {
    healthy: number;
    costOverrun: number;
    scheduleDelay: number;
    critical: number;
  };
  projects: ProjectEVMMetrics[];
}

export interface ProjectEVMResponse {
  metrics: ProjectEVMMetrics;
}

export interface PortfolioEVMResponse {
  summary: PortfolioEVMSummary;
}
