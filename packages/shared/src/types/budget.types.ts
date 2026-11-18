import { z } from "zod";

export const BUDGET_CATEGORIES = [
  "labor",
  "materials",
  "equipment",
  "permits",
  "overhead",
  "subcontractor",
  "contingency",
  "other",
] as const;

export type BudgetCategory = (typeof BUDGET_CATEGORIES)[number];
export type BudgetItemStatus = "pending" | "approved" | "paid";

export interface BudgetItem {
  id: string;
  tenantId: string;
  projectId: string;
  costCodeId?: string | null;
  category: BudgetCategory;
  description: string;
  estimatedCost: number;
  revisedCost?: number;
  actualCost: number;
  committedCost?: number;
  status: BudgetItemStatus;
  notes?: string | null;
  dueDate?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export const createBudgetItemSchema = z.object({
  projectId: z.string().uuid(),
  costCodeId: z.string().uuid().optional().nullable(),
  category: z.enum(BUDGET_CATEGORIES),
  description: z.string().min(1),
  estimatedCost: z.number().positive(),
  notes: z.string().optional(),
  dueDate: z.string().optional(),
  alertThreshold: z.number().min(0).max(100).optional(),
});
export type CreateBudgetItemPayload = z.infer<typeof createBudgetItemSchema>;
export type CreateBudgetItemInput = CreateBudgetItemPayload;

export const updateBudgetItemSchema = z.object({
  costCodeId: z.string().uuid().optional().nullable(),
  description: z.string().optional(),
  estimatedCost: z.number().positive().optional(),
  actualCost: z.number().min(0).optional(),
  status: z.enum(["pending", "approved", "paid"]).optional(),
  notes: z.string().optional(),
  dueDate: z.string().optional(),
});
export type UpdateBudgetItemPayload = z.infer<typeof updateBudgetItemSchema>;
export type UpdateBudgetItemInput = UpdateBudgetItemPayload;

export const updateThresholdSchema = z.object({
  alertThreshold: z.number().min(0).max(200),
});
export type UpdateThresholdPayload = z.infer<typeof updateThresholdSchema>;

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
