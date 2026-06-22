import { z } from "zod";

export const submittalSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  projectId: z.string().uuid(),
  submittalNumber: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  type: z.enum(["product_data", "shop_drawing", "sample", "mockup", "other"]),
  specSection: z.string().nullable(),
  status: z.enum([
    "draft",
    "open",
    "under_review",
    "approved",
    "approved_as_noted",
    "revise_and_resubmit",
    "rejected",
    "closed",
  ]),
  priority: z.enum(["low", "normal", "high", "urgent"]),
  assignedToId: z.string().uuid().nullable(),
  ballInCourt: z.enum([
    "contractor",
    "architect",
    "engineer",
    "owner",
    "consultant",
  ]),
  dueDate: z.coerce.date(),
  dateSubmitted: z.coerce.date().nullable(),
  dateReviewed: z.coerce.date().nullable(),
  dateClosed: z.coerce.date().nullable(),
  officialResponse: z.string().nullable(),
  reviewedById: z.string().uuid().nullable(),
  createdBy: z.string().uuid(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

export type Submittal = z.infer<typeof submittalSchema>;

export const createSubmittalSchema = submittalSchema
  .pick({
    projectId: true,
    title: true,
    description: true,
    type: true,
    specSection: true,
    priority: true,
    assignedToId: true,
    dueDate: true,
  })
  .extend({
    dueDate: z.coerce.date(),
  });

export type CreateSubmittalInput = z.infer<typeof createSubmittalSchema>;

export const updateSubmittalSchema = z.object({
  title: z.string().optional(),
  description: z.string().nullable().optional(),
  type: z
    .enum(["product_data", "shop_drawing", "sample", "mockup", "other"])
    .optional(),
  specSection: z.string().nullable().optional(),
  status: z
    .enum([
      "draft",
      "open",
      "under_review",
      "approved",
      "approved_as_noted",
      "revise_and_resubmit",
      "rejected",
      "closed",
    ])
    .optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
  assignedToId: z.string().uuid().nullable().optional(),
  ballInCourt: z
    .enum(["contractor", "architect", "engineer", "owner", "consultant"])
    .optional(),
  dueDate: z.coerce.date().optional(),
  officialResponse: z.string().nullable().optional(),
});

export type UpdateSubmittalInput = z.infer<typeof updateSubmittalSchema>;
