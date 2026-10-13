import { z } from "zod";
import { paginationQuerySchema } from "@/common/schemas/common.schema.js";
import {
  BUDGET_CATEGORIES,
  createBudgetItemSchema,
  updateBudgetItemSchema,
  updateThresholdSchema,
  createCostCodeSchema,
  updateCostCodeSchema,
  createBudgetTransferSchema,
  rejectBudgetTransferSchema,
  type CreateBudgetItemPayload,
  type UpdateBudgetItemPayload,
  type UpdateThresholdPayload,
  type CreateCostCodeInput,
  type UpdateCostCodeInput,
  type CreateBudgetTransferInput,
  type RejectBudgetTransferInput,
} from "@pillar/shared";

export {
  BUDGET_CATEGORIES,
  createBudgetItemSchema,
  updateBudgetItemSchema,
  updateThresholdSchema,
  createCostCodeSchema,
  updateCostCodeSchema,
  createBudgetTransferSchema,
  rejectBudgetTransferSchema,
  type CreateBudgetItemPayload,
  type UpdateBudgetItemPayload,
  type UpdateThresholdPayload,
  type CreateCostCodeInput,
  type UpdateCostCodeInput,
  type CreateBudgetTransferInput,
  type RejectBudgetTransferInput,
};

export const getBudgetItemsQuerySchema = paginationQuerySchema.extend({
  category: z.enum(BUDGET_CATEGORIES).optional(),
  status: z.enum(["pending", "approved", "paid"]).optional(),
});
export type GetBudgetItemsQuery = z.infer<typeof getBudgetItemsQuerySchema>;

export const getBudgetTransfersQuerySchema = paginationQuerySchema.extend({
  status: z.enum(["pending", "approved", "rejected"]).optional(),
});
export type GetBudgetTransfersQuery = z.infer<
  typeof getBudgetTransfersQuerySchema
>;
