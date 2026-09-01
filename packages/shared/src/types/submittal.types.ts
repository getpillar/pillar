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
    "submitted",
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
  leadTimeDays: z.number().int().nullable().optional(),
  requiredOnSiteDate: z.coerce.date().nullable().optional(),
  revisionNumber: z.number().int().default(1),
  previousSubmittalId: z.string().uuid().nullable().optional(),
  officialResponse: z.string().nullable(),
  reviewedById: z.string().uuid().nullable(),
  createdBy: z.string().uuid(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

export type Submittal = z.infer<typeof submittalSchema>;

export const submittalApprovalStepSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  submittalId: z.string().uuid(),
  stepNumber: z.number().int(),
  role: z.enum(["contractor", "architect", "engineer", "owner", "consultant"]),
  assigneeId: z.string().uuid().nullable(),
  status: z.enum([
    "pending",
    "under_review",
    "approved",
    "approved_as_noted",
    "rejected",
    "skipped",
  ]),
  comments: z.string().nullable(),
  actionDate: z.coerce.date().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

export type SubmittalApprovalStep = z.infer<typeof submittalApprovalStepSchema>;

export const submittalDistributionSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  submittalId: z.string().uuid(),
  userId: z.string().uuid().nullable(),
  email: z.string().email().nullable(),
  role: z.string().nullable(),
  createdAt: z.coerce.date(),
});

export type SubmittalDistribution = z.infer<typeof submittalDistributionSchema>;

export const createSubmittalSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1, "Title is required"),
  description: z.string().nullable().optional(),
  type: z
    .enum(["product_data", "shop_drawing", "sample", "mockup", "other"])
    .optional(),
  submittalType: z
    .enum(["product_data", "shop_drawing", "sample", "mockup", "other"])
    .optional(),
  specSection: z.string().nullable().optional(),
  priority: z
    .enum(["low", "normal", "high", "urgent"])
    .default("normal")
    .optional(),
  assignedToId: z.string().uuid().nullable().optional(),
  dueDate: z.coerce.date().optional(),
  leadTimeDays: z.number().int().nullable().optional(),
  leadTimeWeeks: z.number().optional(),
  packageNumber: z.string().optional(),
  requiredOnSiteDate: z.coerce.date().nullable().optional(),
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
      "submitted",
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
  leadTimeDays: z.number().int().nullable().optional(),
  requiredOnSiteDate: z.coerce.date().nullable().optional(),
  officialResponse: z.string().nullable().optional(),
});

export type UpdateSubmittalInput = z.infer<typeof updateSubmittalSchema>;

export const actionApprovalStepSchema = z.object({
  action: z.enum([
    "approve",
    "approve_as_noted",
    "revise_and_resubmit",
    "reject",
  ]),
  comments: z.string().optional(),
  officialResponse: z.string().optional(),
});

export type ActionApprovalStepInput = z.infer<typeof actionApprovalStepSchema>;

export const createRevisionSchema = z.object({
  notes: z.string().optional(),
});

export type CreateRevisionInput = z.infer<typeof createRevisionSchema>;

export const addDistributionSchema = z.object({
  userId: z.string().uuid().optional(),
  email: z.string().email().optional(),
  role: z.string().optional(),
});

export type AddDistributionInput = z.infer<typeof addDistributionSchema>;
