import { z } from "zod";

export const SUBMITTAL_STATUSES = [
  "draft",
  "open",
  "submitted",
  "under_review",
  "approved",
  "approved_as_noted",
  "revise_and_resubmit",
  "rejected",
  "closed",
] as const;
export const SubmittalStatusSchema = z.enum(SUBMITTAL_STATUSES);
export type SubmittalStatus = (typeof SUBMITTAL_STATUSES)[number];

export const SUBMITTAL_TYPES = [
  "product_data",
  "shop_drawing",
  "sample",
  "mockup",
  "other",
] as const;
export const SubmittalTypeSchema = z.enum(SUBMITTAL_TYPES);
export type SubmittalType = (typeof SUBMITTAL_TYPES)[number];

export const SUBMITTAL_PRIORITIES = [
  "low",
  "normal",
  "high",
  "urgent",
] as const;
export const SubmittalPrioritySchema = z.enum(SUBMITTAL_PRIORITIES);
export type SubmittalPriority = (typeof SUBMITTAL_PRIORITIES)[number];

export const SUBMITTAL_BALL_IN_COURT_PARTIES = [
  "contractor",
  "architect",
  "engineer",
  "owner",
  "consultant",
] as const;
export const SubmittalBallInCourtSchema = z.enum(
  SUBMITTAL_BALL_IN_COURT_PARTIES,
);
export type SubmittalBallInCourt =
  (typeof SUBMITTAL_BALL_IN_COURT_PARTIES)[number];

export const SubmittalIdParamSchema = z.object({
  id: z.string().uuid("Invalid submittal ID"),
});
export type SubmittalIdParam = z.infer<typeof SubmittalIdParamSchema>;
export const submittalIdParamSchema = SubmittalIdParamSchema;

export const SubmittalStepActionParamsSchema = z.object({
  id: z.string().uuid("Invalid submittal ID"),
  stepId: z.string().uuid("Invalid approval step ID"),
});
export type SubmittalStepActionParams = z.infer<
  typeof SubmittalStepActionParamsSchema
>;
export const submittalStepActionParamsSchema = SubmittalStepActionParamsSchema;

export const SubmittalDistParamsSchema = z.object({
  distId: z.string().uuid("Invalid distribution entry ID"),
});
export type SubmittalDistParams = z.infer<typeof SubmittalDistParamsSchema>;
export const submittalDistParamsSchema = SubmittalDistParamsSchema;

export const SubmittalQuerySchema = z.object({
  status: SubmittalStatusSchema.optional(),
  type: SubmittalTypeSchema.optional(),
  ballInCourt: SubmittalBallInCourtSchema.optional(),
  priority: SubmittalPrioritySchema.optional(),
  assignedToId: z.string().uuid("Invalid user ID").optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50).optional(),
});
export type SubmittalQuery = z.infer<typeof SubmittalQuerySchema>;
export const submittalQuerySchema = SubmittalQuerySchema;

export const SubmittalAttachmentSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  submittalId: z.string().uuid(),
  fileName: z.string().min(1).max(255),
  fileUrl: z.string().max(500),
  fileType: z.string().max(100),
  fileSize: z.number().int().nonnegative(),
  description: z.string().max(500).nullable().optional(),
  uploadedBy: z.string(),
  downloadUrl: z.string().optional(),
  createdAt: z.coerce.date(),
  deletedAt: z.coerce.date().nullable().optional(),
  uploader: z
    .object({
      id: z.string(),
      name: z.string(),
    })
    .optional(),
});
export type SubmittalAttachment = z.infer<typeof SubmittalAttachmentSchema>;
export const submittalAttachmentSchema = SubmittalAttachmentSchema;

export const CreateSubmittalAttachmentSchema = z.object({
  fileName: z.string().min(1, "File name is required").max(255),
  fileUrl: z.string().min(1, "File URL or path is required").max(500),
  fileType: z.string().min(1, "File type is required").max(100),
  fileSize: z.number().int().nonnegative("File size must be positive"),
  description: z.string().max(500).optional(),
});
export type CreateSubmittalAttachmentInput = z.infer<
  typeof CreateSubmittalAttachmentSchema
>;
export const createSubmittalAttachmentSchema = CreateSubmittalAttachmentSchema;

export const SubmittalAttachmentParamSchema = z.object({
  id: z.string().uuid("Invalid submittal ID"),
  attachmentId: z.string().uuid("Invalid attachment ID"),
});
export type SubmittalAttachmentParam = z.infer<
  typeof SubmittalAttachmentParamSchema
>;
export const submittalAttachmentParamSchema = SubmittalAttachmentParamSchema;

export const submittalSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  projectId: z.string().uuid(),
  submittalNumber: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  type: SubmittalTypeSchema,
  specSection: z.string().nullable(),
  status: SubmittalStatusSchema,
  priority: SubmittalPrioritySchema,
  assignedToId: z.string().uuid().nullable(),
  ballInCourt: SubmittalBallInCourtSchema,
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
  attachments: z.array(SubmittalAttachmentSchema).optional(),
});
export type Submittal = z.infer<typeof submittalSchema>;
export const SubmittalSchema = submittalSchema;

export const submittalApprovalStepSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  submittalId: z.string().uuid(),
  stepNumber: z.number().int(),
  role: SubmittalBallInCourtSchema,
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
export const SubmittalApprovalStepSchema = submittalApprovalStepSchema;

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
export const SubmittalDistributionSchema = submittalDistributionSchema;

// ============================================================================
// Mutation Schemas
// ============================================================================

export const createSubmittalSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  title: z.string().min(1, "Title is required"),
  description: z.string().nullable().optional(),
  type: SubmittalTypeSchema.optional(),
  submittalType: SubmittalTypeSchema.optional(),
  specSection: z.string().nullable().optional(),
  priority: SubmittalPrioritySchema.default("normal").optional(),
  assignedToId: z.string().uuid("Invalid assignee ID").nullable().optional(),
  dueDate: z.coerce.date().optional(),
  leadTimeDays: z.number().int().nullable().optional(),
  leadTimeWeeks: z.number().optional(),
  packageNumber: z.string().optional(),
  requiredOnSiteDate: z.coerce.date().nullable().optional(),
});
export type CreateSubmittalInput = z.infer<typeof createSubmittalSchema>;
export const CreateSubmittalSchema = createSubmittalSchema;

export const updateSubmittalSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  type: SubmittalTypeSchema.optional(),
  specSection: z.string().nullable().optional(),
  status: SubmittalStatusSchema.optional(),
  priority: SubmittalPrioritySchema.optional(),
  assignedToId: z.string().uuid("Invalid assignee ID").nullable().optional(),
  ballInCourt: SubmittalBallInCourtSchema.optional(),
  dueDate: z.coerce.date().optional(),
  leadTimeDays: z.number().int().nullable().optional(),
  requiredOnSiteDate: z.coerce.date().nullable().optional(),
  officialResponse: z.string().nullable().optional(),
});
export type UpdateSubmittalInput = z.infer<typeof updateSubmittalSchema>;
export const UpdateSubmittalSchema = updateSubmittalSchema;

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
export const ActionApprovalStepSchema = actionApprovalStepSchema;

export const createRevisionSchema = z.object({
  notes: z.string().optional(),
});
export type CreateRevisionInput = z.infer<typeof createRevisionSchema>;
export const CreateRevisionSchema = createRevisionSchema;

export const addDistributionSchema = z.object({
  userId: z.string().uuid("Invalid user ID").optional(),
  email: z.string().email("Invalid email format").optional(),
  role: z.string().optional(),
});
export type AddDistributionInput = z.infer<typeof addDistributionSchema>;
export const AddDistributionSchema = addDistributionSchema;

export interface SubmittalStats {
  totalCount: number;
  openCount: number;
  underReviewCount: number;
  approvedCount: number;
  rejectedCount: number;
  overdueCount: number;
  avgReviewDays: number;
}
