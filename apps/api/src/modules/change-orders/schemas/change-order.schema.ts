import { z } from "zod";
import { paginationQuerySchema } from "@/common/schemas/common.schema.js";

export const changeOrderTypeEnum = z.enum(["pco", "cor", "oco", "cco"]);
export const changeOrderPriorityEnum = z.enum([
  "low",
  "medium",
  "high",
  "urgent",
]);
export const changeOrderItemCategoryEnum = z.enum([
  "labor",
  "materials",
  "equipment",
  "subcontractor",
  "other",
]);

export const changeOrderItemInputSchema = z.object({
  category: changeOrderItemCategoryEnum,
  description: z.string().min(1),
  quantity: z.number().positive().optional(),
  unitCost: z.number(),
  budgetItemId: z.string().uuid().optional(),
  notes: z.string().optional(),
});

export const createChangeOrderSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1).max(255),
  description: z.string().optional(),
  reason: z.string().optional(),
  changeOrderType: changeOrderTypeEnum.optional(),
  priority: changeOrderPriorityEnum.optional(),
  estimatedCost: z.number().optional(),
  scheduleDays: z.number().int().optional(),
  scheduleImpact: z.boolean().optional(),
  drawingRef: z.string().max(255).optional(),
  specSection: z.string().max(100).optional(),
  subcontractorId: z.string().uuid().nullable().optional(),
  items: z.array(changeOrderItemInputSchema).optional(),
});

export const updateChangeOrderSchema = z.object({
  title: z.string().min(1).max(255).optional(),
  description: z.string().optional(),
  reason: z.string().optional(),
  changeOrderType: changeOrderTypeEnum.optional(),
  priority: changeOrderPriorityEnum.optional(),
  estimatedCost: z.number().optional(),
  scheduleDays: z.number().int().optional(),
  scheduleImpact: z.boolean().optional(),
  drawingRef: z.string().max(255).optional(),
  specSection: z.string().max(100).optional(),
  subcontractorId: z.string().uuid().nullable().optional(),
});

export const addItemSchema = changeOrderItemInputSchema;

export const rejectSchema = z.object({
  reason: z.string().min(1),
});

export const approveSchema = z.object({
  approvedCost: z.number().optional(),
});

export const listProjectChangeOrdersQuerySchema = paginationQuerySchema.extend({
  status: z.string().optional(),
  changeOrderType: z.string().optional(),
  search: z.string().optional(),
});

export const changeOrderItemParamSchema = z.object({
  id: z.string().uuid("Invalid change order ID"),
  itemId: z.string().uuid("Invalid item ID"),
});

export const getChangeOrderQuerySchema = z.object({
  itemPage: z.coerce.number().int().min(1).optional(),
  itemLimit: z.coerce.number().int().min(1).max(100).optional(),
});

export const getChangeOrderItemsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type CreateChangeOrderSchema = z.infer<typeof createChangeOrderSchema>;
export type UpdateChangeOrderSchema = z.infer<typeof updateChangeOrderSchema>;
export type AddItemSchema = z.infer<typeof addItemSchema>;
export type ListProjectChangeOrdersQuery = z.infer<
  typeof listProjectChangeOrdersQuerySchema
>;
