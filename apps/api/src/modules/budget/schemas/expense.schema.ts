import { z } from "zod";
import { paginationQuerySchema } from "@/common/schemas/common.schema.js";
import {
  EXPENSE_CATEGORIES,
  createExpenseSchema,
  updateExpenseSchema,
  transitionStatusSchema,
  type CreateExpensePayload,
  type UpdateExpensePayload,
  type TransitionStatusPayload,
} from "@pillar/shared";

export {
  EXPENSE_CATEGORIES,
  createExpenseSchema,
  updateExpenseSchema,
  transitionStatusSchema,
  type CreateExpensePayload,
  type UpdateExpensePayload,
  type TransitionStatusPayload,
};

export const getExpensesQuerySchema = paginationQuerySchema.extend({
  projectId: z.string().uuid().optional(),
  category: z.string().optional(),
  status: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});
export type GetExpensesQuery = z.infer<typeof getExpensesQuerySchema>;

export const getProjectExpensesQuerySchema = paginationQuerySchema.extend({
  category: z.string().optional(),
  status: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});
export type GetProjectExpensesQuery = z.infer<
  typeof getProjectExpensesQuerySchema
>;
