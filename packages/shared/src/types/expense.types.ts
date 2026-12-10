import { z } from "zod";
import type { BudgetCategory } from "./budget.types.js";

// Expense Types
export type ExpenseStatus = "pending" | "approved" | "rejected";

export const EXPENSE_CATEGORIES = [
  "labor",
  "materials",
  "equipment",
  "permits",
  "overhead",
  "subcontractor",
  "travel",
  "other",
] as const;

export interface Expense {
  id: string;
  tenantId: string;
  projectId: string;
  budgetItemId?: string | null;
  amount: number;
  taxProfileId?: string | null;
  subtotal?: number;
  taxAmount?: number;
  withholdingAmount?: number;
  netPayable?: number;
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

export const createExpenseSchema = z.object({
  projectId: z.string().uuid(),
  budgetItemId: z.string().uuid().optional(),
  taxProfileId: z.string().uuid().optional().nullable(),
  amount: z.number().positive(),
  currency: z.string().length(3).optional(),
  vendor: z.string().optional(),
  description: z.string().min(1),
  category: z.enum(EXPENSE_CATEGORIES),
  receiptUrl: z.string().url().optional(),
  expenseDate: z.string(),
});
export type CreateExpensePayload = z.infer<typeof createExpenseSchema>;
export type CreateExpenseInput = CreateExpensePayload;

export const updateExpenseSchema = z.object({
  budgetItemId: z.string().uuid().optional().nullable(),
  taxProfileId: z.string().uuid().optional().nullable(),
  amount: z.number().positive().optional(),
  vendor: z.string().optional(),
  description: z.string().optional(),
  category: z.string().optional(),
  receiptUrl: z.string().url().optional(),
  expenseDate: z.string().optional(),
});
export type UpdateExpensePayload = z.infer<typeof updateExpenseSchema>;
export type UpdateExpenseInput = UpdateExpensePayload;

export const transitionStatusSchema = z.object({
  status: z.enum(["approved", "rejected", "pending"]),
});
export type TransitionStatusPayload = z.infer<typeof transitionStatusSchema>;
