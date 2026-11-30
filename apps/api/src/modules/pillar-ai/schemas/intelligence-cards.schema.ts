import { z } from "zod";

/**
 * PillarAI Domain Event types supported for manual analysis triggers.
 */
export const domainEventTypeEnum = z.enum([
  "TASK_DELAYED",
  "PO_STATUS_CHANGED",
  "BUDGET_OVERRUN",
  "RFI_OVERDUE",
  "SAFETY_INCIDENT_REPORTED",
  "CHANGE_ORDER_APPROVED",
  "INSPECTION_FAILED",
  "PERMIT_EXPIRING",
]);

/**
 * Intelligence Card severity levels.
 */
export const intelligenceCardSeverityEnum = z.enum([
  "critical",
  "high",
  "medium",
  "low",
  "info",
]);

/**
 * Intelligence Card review and lifecycle statuses.
 */
export const intelligenceCardStatusEnum = z.enum([
  "pending_review",
  "approved",
  "rejected",
  "expired",
  "auto_resolved",
]);

/**
 * AI Run Log status enum.
 */
export const aiRunStatusEnum = z.enum([
  "success",
  "skipped",
  "failed",
  "guardrail_rejected",
]);

// --- Param Schemas ---

export const cardIdParamSchema = z.object({
  cardId: z.string().uuid("Invalid card ID"),
});
export type CardIdParam = z.infer<typeof cardIdParamSchema>;

export const conversationIdParamSchema = z.object({
  conversationId: z.string().uuid("Invalid conversation ID"),
});
export type ConversationIdParam = z.infer<typeof conversationIdParamSchema>;

export const cardActionParamsSchema = z.object({
  cardId: z.string().uuid("Invalid card ID"),
  actionId: z.string().min(1, "actionId is required"),
});
export type CardActionParams = z.infer<typeof cardActionParamsSchema>;

export const healthAssessmentParamsSchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
});
export type HealthAssessmentParams = z.infer<
  typeof healthAssessmentParamsSchema
>;

// --- Query Schemas ---

export const aiCostsQuerySchema = z.object({
  projectId: z.string().uuid("Invalid project ID").optional(),
  startDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .optional(),
  endDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .optional(),
});
export type AICostsQuery = z.infer<typeof aiCostsQuerySchema>;

export const listConversationsQuerySchema = z.object({
  projectId: z.string().uuid("Invalid project ID").optional(),
  page: z
    .string()
    .or(z.number())
    .default("1")
    .transform(Number)
    .pipe(z.number().int().min(1)),
  limit: z
    .string()
    .or(z.number())
    .default("20")
    .transform(Number)
    .pipe(z.number().int().min(1).max(50)),
});
export type ListConversationsQuery = z.infer<
  typeof listConversationsQuerySchema
>;

export const listIntelligenceCardsQuerySchema = z.object({
  projectId: z.string().uuid("Invalid project ID").optional(),
  status: intelligenceCardStatusEnum.optional(),
  severity: intelligenceCardSeverityEnum.optional(),
  page: z
    .string()
    .or(z.number())
    .default("1")
    .transform(Number)
    .pipe(z.number().int().min(1)),
  limit: z
    .string()
    .or(z.number())
    .default("20")
    .transform(Number)
    .pipe(z.number().int().min(1).max(100)),
});
export type ListIntelligenceCardsQuery = z.infer<
  typeof listIntelligenceCardsQuerySchema
>;

export const aiRunsQuerySchema = z.object({
  projectId: z.string().uuid("Invalid project ID").optional(),
  status: aiRunStatusEnum.or(z.string()).optional(),
  limit: z
    .string()
    .or(z.number())
    .default("20")
    .transform(Number)
    .pipe(z.number().int().min(1).max(100)),
});
export type AIRunsQuery = z.infer<typeof aiRunsQuerySchema>;

export const healthAssessmentQuerySchema = z.object({
  forceFresh: z.string().or(z.boolean()).optional(),
});
export type HealthAssessmentQuery = z.infer<typeof healthAssessmentQuerySchema>;

export const streamTicketQuerySchema = z.object({
  ticket: z.string().optional(),
});
export type StreamTicketQuery = z.infer<typeof streamTicketQuerySchema>;

// --- Body Schemas ---

export const embedDocumentBodySchema = z.object({
  projectId: z.string().uuid("Invalid project ID").optional(),
  documentId: z.string().min(1, "documentId is required"),
  documentName: z.string().min(1, "documentName is required"),
  documentType: z
    .enum(["contract", "spec", "submittal", "blueprint", "general"])
    .or(z.string())
    .optional(),
  content: z.string().min(1, "content is required"),
});
export type EmbedDocumentBody = z.infer<typeof embedDocumentBodySchema>;

export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant", "system"]),
  content: z.string(),
});

export const aiChatBodySchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  message: z.string().min(1, "Message is required"),
  conversationId: z.string().uuid("Invalid conversation ID").optional(),
  title: z.string().max(255).optional(),
  history: z.array(chatMessageSchema).optional(),
  stream: z.boolean().optional(),
});
export type AIChatBody = z.infer<typeof aiChatBodySchema>;

export const createConversationBodySchema = z.object({
  projectId: z.string().uuid("Invalid project ID").optional(),
  title: z.string().max(255).optional(),
});
export type CreateConversationBody = z.infer<
  typeof createConversationBodySchema
>;

export const reviewCardBodySchema = z.object({
  status: z.enum(["approved", "rejected"], {
    errorMap: () => ({ message: "Status must be approved or rejected" }),
  }),
});
export type ReviewCardBody = z.infer<typeof reviewCardBodySchema>;

export const triggerAnalysisBodySchema = z.object({
  projectId: z.string().uuid("Invalid project ID"),
  eventType: domainEventTypeEnum.or(z.string()).default("TASK_DELAYED"),
});
export type TriggerAnalysisBody = z.infer<typeof triggerAnalysisBodySchema>;

export const healthAssessmentBodySchema = z.object({
  forceFresh: z.boolean().optional(),
});
export type HealthAssessmentBody = z.infer<typeof healthAssessmentBodySchema>;
