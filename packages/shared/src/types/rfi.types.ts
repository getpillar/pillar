import { z } from "zod";

export const RFI_STATUSES = [
  "draft",
  "open",
  "under_review",
  "answered",
  "closed",
  "void",
] as const;
export const RfiStatusSchema = z.enum(RFI_STATUSES);
export type RfiStatus = (typeof RFI_STATUSES)[number];

export const RFI_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export const RfiPrioritySchema = z.enum(RFI_PRIORITIES);
export type RfiPriority = (typeof RFI_PRIORITIES)[number];

export const BALL_IN_COURT_PARTIES = [
  "contractor",
  "architect",
  "engineer",
  "owner",
  "consultant",
] as const;
export const BallInCourtSchema = z.enum(BALL_IN_COURT_PARTIES);
export type BallInCourt = (typeof BALL_IN_COURT_PARTIES)[number];

export interface RFI {
  id: string;
  tenantId: string;
  projectId: string;
  rfiNumber: string;
  subject: string;
  question: string;
  suggestedAnswer?: string | null;
  drawingRef?: string | null;
  specSection?: string | null;
  location?: string | null;
  status: RfiStatus;
  priority: RfiPriority;
  assignedToId?: string | null;
  ballInCourt: BallInCourt;
  dateSubmitted?: Date | null;
  dateRequired: Date;
  dateAnswered?: Date | null;
  dateClosed?: Date | null;
  costImpact: boolean;
  scheduleImpact: boolean;
  costAmount?: number | null;
  scheduleDays?: number | null;
  impactNotes?: string | null;
  officialAnswer?: string | null;
  answeredById?: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;

  // Relations that will be returned by API
  assignedTo?: { id: string; name: string; email: string } | null;
  creator?: { id: string; name: string } | null;
  attachments?: RfiAttachment[];
  _count?: { responses: number; attachments: number };
  daysUntilDue?: number;
  isOverdue?: boolean;
}

export const RfiAttachmentSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  rfiId: z.string().uuid(),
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
export type RfiAttachment = z.infer<typeof RfiAttachmentSchema>;

export const CreateRfiAttachmentSchema = z.object({
  fileName: z.string().min(1, "File name is required").max(255),
  fileUrl: z.string().min(1, "File URL or path is required").max(500),
  fileType: z.string().min(1, "File type is required").max(100),
  fileSize: z.number().int().nonnegative("File size must be positive"),
  description: z.string().max(500).optional(),
});
export type CreateRfiAttachmentInput = z.infer<
  typeof CreateRfiAttachmentSchema
>;

export const RfiAttachmentParamSchema = z.object({
  id: z.string().uuid("Invalid RFI ID"),
  attachmentId: z.string().uuid("Invalid attachment ID"),
});
export type RfiAttachmentParam = z.infer<typeof RfiAttachmentParamSchema>;

export interface AgingDistribution {
  bucket0To7: number;
  bucket8To14: number;
  bucket15To30: number;
  bucket30Plus: number;
}

export interface BallInCourtSummary {
  party: BallInCourt;
  totalCount: number;
  overdueCount: number;
  avgDaysOpen: number;
}

export interface CycleTimeMetrics {
  avgResponseDays: number;
  targetResponseDays: number;
  totalOpenCount: number;
  totalOverdueCount: number;
  agingDistribution: AgingDistribution;
  ballInCourtBreakdown: BallInCourtSummary[];
}

export interface CycleTimeIntelligenceResponse {
  rfis: CycleTimeMetrics;
  submittals: CycleTimeMetrics;
  overallHealthScore: number;
}

export const RfiIdParamSchema = z.object({
  id: z.string().uuid("Invalid RFI ID"),
});
export type RfiIdParam = z.infer<typeof RfiIdParamSchema>;

export const BallInCourtParamSchema = z.object({
  party: BallInCourtSchema,
});
export type BallInCourtParam = z.infer<typeof BallInCourtParamSchema>;

export const ProjectRoutingRuleParamSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
});
export type ProjectRoutingRuleParam = z.infer<
  typeof ProjectRoutingRuleParamSchema
>;

export const RoutingRuleParamSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  id: z.string().uuid("Invalid routing rule ID"),
});
export type RoutingRuleParam = z.infer<typeof RoutingRuleParamSchema>;

export const CreateRfiSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  subject: z.string().min(1, "Subject is required").max(255),
  question: z.string().min(1, "Question is required"),
  suggestedAnswer: z.string().optional(),
  drawingRef: z.string().max(255).optional(),
  specSection: z.string().max(100).optional(),
  location: z.string().max(255).optional(),
  priority: RfiPrioritySchema.optional().default("normal"),
  assignedToId: z.string().uuid("Invalid assignee ID").optional(),
  ballInCourt: BallInCourtSchema.optional().default("contractor"),
  dateRequired: z.string().refine((s) => !isNaN(Date.parse(s)), {
    message: "dateRequired must be a valid ISO date string",
  }),
  costImpact: z.boolean().optional().default(false),
  scheduleImpact: z.boolean().optional().default(false),
  costAmount: z.number().optional(),
  scheduleDays: z.number().int().optional(),
  impactNotes: z.string().optional(),
  distributionUserIds: z.array(z.string().uuid("Invalid user ID")).optional(),
});
export type CreateRfiInput = z.infer<typeof CreateRfiSchema>;

export const UpdateRfiSchema = CreateRfiSchema.partial().omit({
  projectId: true,
});
export type UpdateRfiInput = z.infer<typeof UpdateRfiSchema>;

export const RespondToRfiSchema = z.object({
  response: z.string().min(1, "Response cannot be empty"),
  isOfficial: z.boolean().optional().default(false),
});
export type RespondToRfiInput = z.infer<typeof RespondToRfiSchema>;

export const CloseRfiSchema = z.object({
  officialAnswer: z.string().optional(),
});
export type CloseRfiInput = z.infer<typeof CloseRfiSchema>;

export const CreateRoutingRuleSchema = z.object({
  specSection: z.string().min(1, "Specification section is required").max(100),
  assigneeId: z.string().uuid("Invalid assignee user ID"),
  defaultBallInCourt: BallInCourtSchema.or(z.string())
    .optional()
    .default("architect"),
});
export type CreateRoutingRuleInput = z.infer<typeof CreateRoutingRuleSchema>;

export const RfiQuerySchema = z.object({
  status: RfiStatusSchema.optional(),
  ballInCourt: BallInCourtSchema.optional(),
  priority: RfiPrioritySchema.optional(),
  assignedToId: z.string().uuid("Invalid user ID").optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50).optional(),
});
export type RfiQuery = z.infer<typeof RfiQuerySchema>;

export const RfiDetailQuerySchema = z.object({
  responsePage: z.coerce.number().int().min(1).default(1).optional(),
  responseLimit: z.coerce.number().int().min(1).max(100).default(50).optional(),
});
export type RfiDetailQuery = z.infer<typeof RfiDetailQuerySchema>;

export const RfiResponseQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50).optional(),
});
export type RfiResponseQuery = z.infer<typeof RfiResponseQuerySchema>;

export const CycleTimeQuerySchema = z.object({
  projectId: z.string().uuid("Invalid project ID").optional(),
});
export type CycleTimeQuery = z.infer<typeof CycleTimeQuerySchema>;
