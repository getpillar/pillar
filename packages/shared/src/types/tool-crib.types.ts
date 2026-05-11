import { z } from "zod";

export const ToolCribCategorySchema = z.enum([
  "tool",
  "key",
  "generator",
  "radio",
  "ppe",
  "other",
]);
export type ToolCribCategory = z.infer<typeof ToolCribCategorySchema>;

export const ToolConditionSchema = z.enum([
  "excellent",
  "good",
  "fair",
  "poor",
]);
export type ToolCondition = z.infer<typeof ToolConditionSchema>;

export const ToolCribItemSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  projectId: z.string().uuid(),
  itemNumber: z.string(),
  name: z.string(),
  category: ToolCribCategorySchema,
  description: z.string().nullable().optional(),
  serialNumber: z.string().nullable().optional(),
  quantity: z.number().int(),
  availableQty: z.number().int(),
  condition: ToolConditionSchema,
  storageLocation: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  isActive: z.boolean(),
  createdBy: z.string().uuid(),
  createdAt: z.string(),
  updatedAt: z.string(),

  // Optional relations
  creator: z
    .object({
      id: z.string(),
      name: z.string(),
    })
    .optional()
    .nullable(),
  checkouts: z.array(z.unknown()).optional(),
});

export type ToolCribItem = z.infer<typeof ToolCribItemSchema>;

export const CreateToolCribItemSchema = z.object({
  projectId: z.string().uuid(),
  name: z.string().min(1, "Name is required").max(255),
  category: ToolCribCategorySchema,
  description: z.string().optional(),
  serialNumber: z.string().max(255).optional(),
  quantity: z.number().int().min(1, "Quantity must be at least 1").default(1),
  condition: ToolConditionSchema.default("good"),
  storageLocation: z.string().max(255).optional(),
  notes: z.string().optional(),
});

export type CreateToolCribItemInput = z.infer<typeof CreateToolCribItemSchema>;

export const UpdateToolCribItemSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  category: ToolCribCategorySchema.optional(),
  description: z.string().nullable().optional(),
  serialNumber: z.string().max(255).nullable().optional(),
  quantity: z.number().int().min(1).optional(),
  condition: ToolConditionSchema.optional(),
  storageLocation: z.string().max(255).nullable().optional(),
  notes: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
});

export type UpdateToolCribItemInput = z.infer<typeof UpdateToolCribItemSchema>;

export const ToolCheckoutSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  toolCribItemId: z.string().uuid(),
  quantity: z.number().int(),
  checkedOutById: z.string().uuid(),
  checkedOutAt: z.string(),
  expectedReturnAt: z.string().nullable().optional(),
  returnedAt: z.string().nullable().optional(),
  returnedById: z.string().uuid().nullable().optional(),
  conditionOut: z.string(),
  conditionIn: z.string().nullable().optional(),
  notesOut: z.string().nullable().optional(),
  notesIn: z.string().nullable().optional(),
  createdAt: z.string(),

  // Optional relations
  checkedOutBy: z
    .object({
      id: z.string(),
      name: z.string(),
    })
    .optional()
    .nullable(),
  returnedBy: z
    .object({
      id: z.string(),
      name: z.string(),
    })
    .optional()
    .nullable(),
  toolCribItem: z
    .object({
      id: z.string(),
      name: z.string(),
      itemNumber: z.string(),
    })
    .optional()
    .nullable(),
});

export type ToolCheckout = z.infer<typeof ToolCheckoutSchema>;

export const CreateToolCheckoutSchema = z.object({
  quantity: z.number().int().min(1, "Must checkout at least 1").default(1),
  expectedReturnAt: z.string().datetime().optional(),
  conditionOut: ToolConditionSchema,
  notesOut: z.string().optional(),
});

export type CreateToolCheckoutInput = z.infer<typeof CreateToolCheckoutSchema>;

export const ReturnToolCheckoutSchema = z.object({
  checkoutId: z.string().uuid(),
  conditionIn: ToolConditionSchema,
  notesIn: z.string().optional(),
});

export type ReturnToolCheckoutInput = z.infer<typeof ReturnToolCheckoutSchema>;
