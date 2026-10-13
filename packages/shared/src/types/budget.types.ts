import { z } from "zod";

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
  costCodeId?: string | null;
  category: BudgetCategory;
  description: string;
  estimatedCost: number;
  actualCost: number;
  committedCost?: number;
  status: BudgetItemStatus;
  notes?: string | null;
  dueDate?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateBudgetItemInput {
  projectId: string;
  costCodeId?: string | null;
  category: BudgetCategory;
  description: string;
  estimatedCost: number;
  notes?: string;
  dueDate?: string;
  alertThreshold?: number;
}

export type UpdateBudgetItemInput = Partial<CreateBudgetItemInput>;

export const createCostCodeSchema = z.object({
  code: z.string().min(1),
  division: z.string().min(1),
  description: z.string().min(1),
  parentCostCodeId: z.string().uuid().optional().nullable(),
});

export type CreateCostCodeInput = z.infer<typeof createCostCodeSchema>;

export const updateCostCodeSchema = z.object({
  code: z.string().min(1).optional(),
  division: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  parentCostCodeId: z.string().uuid().optional().nullable(),
});

export type UpdateCostCodeInput = z.infer<typeof updateCostCodeSchema>;

export const createBudgetTransferSchema = z.object({
  projectId: z.string().uuid(),
  fromBudgetItemId: z.string().uuid(),
  toBudgetItemId: z.string().uuid(),
  amount: z.number().positive(),
  reason: z.string().min(1),
});

export type CreateBudgetTransferInput = z.infer<
  typeof createBudgetTransferSchema
>;

export const approveBudgetTransferSchema = z.object({});

export const rejectBudgetTransferSchema = z.object({
  reason: z.string().min(1),
});

export type RejectBudgetTransferInput = z.infer<
  typeof rejectBudgetTransferSchema
>;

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
