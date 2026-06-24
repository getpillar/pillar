import { z } from "zod";

export const FipTradeSchema = z.enum([
  "framing",
  "electrical",
  "plumbing",
  "hvac",
  "drywall",
  "concrete",
  "roofing",
  "masonry",
  "painting",
  "flooring",
  "fire_protection",
  "other",
]);

export type FipTrade = z.infer<typeof FipTradeSchema>;

export const FipStatusSchema = z.enum([
  "draft",
  "in_progress",
  "passed",
  "failed",
  "needs_correction",
]);

export type FipStatus = z.infer<typeof FipStatusSchema>;

export const FipItemResultSchema = z.enum(["pending", "pass", "fail", "na"]);

export type FipItemResult = z.infer<typeof FipItemResultSchema>;

export const FipChecklistItemSchema = z.object({
  id: z.string().uuid(),
  checklistId: z.string().uuid(),
  sortOrder: z.number().int(),
  title: z.string(),
  description: z.string().optional().nullable(),
  result: FipItemResultSchema,
  notes: z.string().optional().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type FipChecklistItem = z.infer<typeof FipChecklistItemSchema>;

export const FipChecklistSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  projectId: z.string().uuid(),
  checklistNumber: z.string(),
  title: z.string(),
  trade: FipTradeSchema,
  location: z.string().optional().nullable(),
  drawingRef: z.string().optional().nullable(),
  specSection: z.string().optional().nullable(),
  status: FipStatusSchema,
  inspectedAt: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  createdBy: z.string(),
  inspectedBy: z.string().optional().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  items: z.array(FipChecklistItemSchema).optional(),
});

export type FipChecklist = z.infer<typeof FipChecklistSchema>;

export const CreateFipChecklistSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1, "Title is required"),
  trade: FipTradeSchema,
  location: z.string().optional(),
  drawingRef: z.string().optional(),
  specSection: z.string().optional(),
  notes: z.string().optional(),
  items: z
    .array(
      z.object({
        title: z.string().min(1, "Item title is required"),
        description: z.string().optional(),
      }),
    )
    .min(1, "At least one item is required"),
});

export type CreateFipChecklistInput = z.infer<typeof CreateFipChecklistSchema>;

export const UpdateFipChecklistSchema = z.object({
  title: z.string().optional(),
  trade: FipTradeSchema.optional(),
  location: z.string().optional(),
  drawingRef: z.string().optional(),
  specSection: z.string().optional(),
  status: FipStatusSchema.optional(),
  notes: z.string().optional(),
});

export type UpdateFipChecklistInput = z.infer<typeof UpdateFipChecklistSchema>;

export const UpdateFipChecklistItemSchema = z.object({
  result: FipItemResultSchema.optional(),
  notes: z.string().optional().nullable(),
});

export type UpdateFipChecklistItemInput = z.infer<
  typeof UpdateFipChecklistItemSchema
>;
