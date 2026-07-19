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
