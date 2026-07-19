import type { BudgetCategory } from "./budget.types.js";

// Expense Types
export type ExpenseStatus = "pending" | "approved" | "rejected";

export interface Expense {
  id: string;
  tenantId: string;
  projectId: string;
  budgetItemId?: string | null;
  amount: number;
  currency: string;
  vendor?: string | null;
  description: string;
  category: BudgetCategory;
  receiptUrl?: string | null;
  expenseDate: Date;
  status: ExpenseStatus;
  approvedBy?: string | null;
  approvedAt?: Date | null;
  createdBy?: string | null;
  createdAt: Date;
  updatedAt: Date;

  // Relations
  project?: { id: string; name: string } | null;
  budgetItem?: { id: string; description: string; category: string } | null;
  creator?: { id: string; name: string } | null;
}

export interface CreateExpenseInput {
  projectId: string;
  budgetItemId?: string;
  amount: number;
  currency?: string;
  vendor?: string;
  description: string;
  category: BudgetCategory | "travel";
  receiptUrl?: string;
  expenseDate: string;
}

export type UpdateExpenseInput = Partial<CreateExpenseInput>;
