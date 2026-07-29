// Budget Types
export type BudgetCategory =
  | "labor"
  | "materials"
  | "equipment"
  | "permits"
  | "overhead"
  | "subcontractor"
  | "contingency"
  | "other";
export type BudgetItemStatus = "pending" | "approved" | "paid";

export interface BudgetItem {
  id: string;
  tenantId: string;
  projectId: string;
  category: BudgetCategory;
  description: string;
  estimatedCost: number;
  actualCost: number;
  status: BudgetItemStatus;
  notes?: string | null;
  dueDate?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateBudgetItemInput {
  projectId: string;
  category: BudgetCategory;
  description: string;
  estimatedCost: number;
  notes?: string;
  dueDate?: string;
  alertThreshold?: number;
}

export type UpdateBudgetItemInput = Partial<CreateBudgetItemInput>;

export type AnomalyType =
  | "CRITICAL_OVERRUN"
  | "HIGH_BURN_PACE"
  | "THRESHOLD_BREACH"
  | "ON_TRACK";

export type AnomalySeverity = "critical" | "warning" | "info" | "normal";

export interface BudgetItemAnomaly {
  budgetItemId: string;
  category: BudgetCategory;
  description: string;
  estimatedCost: number;
  actualCost: number;
  burnRatePercentage: number;
  projectProgressPercentage: number;
  variancePercentage: number;
  projectedOverrun: number;
  anomalyType: AnomalyType;
  severity: AnomalySeverity;
  recommendation: string;
}

export interface BudgetBurnRateSummary {
  totalEstimatedCost: number;
  totalActualCost: number;
  overallBurnRatePercentage: number;
  projectProgressPercentage: number;
  variancePercentage: number;
  projectedProjectOverrun: number;
  totalAnomaliesCount: number;
  criticalOverrunCount: number;
  highBurnPaceCount: number;
  budgetHealthScore: number;
}

export interface BudgetAnomalyResponse {
  summary: BudgetBurnRateSummary;
  anomalies: BudgetItemAnomaly[];
}
