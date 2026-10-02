import { z } from "zod";

/**
 * Zod validation schemas for PillarAI server endpoints.
 * Enforces production-grade input constraints to prevent OOM, context overflow,
 * and malicious/unexpected payload formats.
 */

export const MAX_CHAT_MESSAGE_LENGTH = 10_000; // 10,000 characters (~2,500 tokens)
export const MAX_CHAT_HISTORY_LENGTH = 50; // Max 50 previous messages
export const MAX_DOCUMENT_CONTENT_LENGTH = 512_000; // 500KB (~512,000 characters)
export const MAX_NOTES_LENGTH = 5_000; // 5,000 characters

export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant", "system"], {
    errorMap: () => ({
      message: "role must be 'user', 'assistant', or 'system'",
    }),
  }),
  content: z
    .string({ required_error: "history message content is required" })
    .min(1, "history message content cannot be empty")
    .max(20_000, "history message content cannot exceed 20,000 characters"),
});

export const chatRequestBodySchema = z.object({
  tenantId: z.string().min(1, "tenantId cannot be empty").optional(),
  userId: z.string().min(1, "userId cannot be empty").optional(),
  projectId: z
    .string({ required_error: "projectId is required" })
    .min(1, "projectId is required"),
  message: z
    .string({ required_error: "message is required" })
    .min(1, "message cannot be empty")
    .max(
      MAX_CHAT_MESSAGE_LENGTH,
      `message length must not exceed ${MAX_CHAT_MESSAGE_LENGTH.toLocaleString()} characters`,
    ),
  stream: z.boolean().optional(),
  history: z
    .array(chatMessageSchema)
    .max(
      MAX_CHAT_HISTORY_LENGTH,
      `history array cannot exceed ${MAX_CHAT_HISTORY_LENGTH} messages`,
    )
    .optional(),
});

export type ChatRequestBody = z.infer<typeof chatRequestBodySchema>;

export const documentEmbedBodySchema = z.object({
  tenantId: z.string().min(1, "tenantId cannot be empty").optional(),
  projectId: z.string().min(1, "projectId cannot be empty").optional(),
  documentId: z
    .string({ required_error: "documentId is required" })
    .min(1, "documentId is required"),
  documentName: z
    .string({ required_error: "documentName is required" })
    .min(1, "documentName is required")
    .max(500, "documentName cannot exceed 500 characters"),
  documentType: z
    .string()
    .max(100, "documentType cannot exceed 100 characters")
    .optional(),
  content: z
    .string({ required_error: "content is required" })
    .min(1, "content cannot be empty")
    .max(
      MAX_DOCUMENT_CONTENT_LENGTH,
      `content length must not exceed 500KB (${MAX_DOCUMENT_CONTENT_LENGTH.toLocaleString()} characters)`,
    ),
});

export type DocumentEmbedBody = z.infer<typeof documentEmbedBodySchema>;

export const cardApproveBodySchema = z.object({
  tenantId: z.string().min(1, "tenantId cannot be empty").optional(),
  userId: z.string().min(1, "userId cannot be empty").optional(),
  cardId: z
    .string({ required_error: "cardId is required" })
    .min(1, "cardId is required"),
  decision: z.enum(["approve", "reject"], {
    errorMap: () => ({
      message: "decision must be either 'approve' or 'reject'",
    }),
  }),
  notes: z
    .string()
    .max(
      MAX_NOTES_LENGTH,
      `notes cannot exceed ${MAX_NOTES_LENGTH.toLocaleString()} characters`,
    )
    .optional(),
});

export type CardApproveBody = z.infer<typeof cardApproveBodySchema>;

export const projectHealthAssessmentParamsSchema = z.object({
  projectId: z
    .string({ required_error: "projectId parameter is required" })
    .min(1, "projectId is required"),
});

export const projectHealthAssessmentQuerySchema = z.object({
  tenantId: z.string().optional(),
  forceFreshAi: z.string().optional(),
});

export const projectHealthAssessmentBodySchema = z
  .object({
    tenantId: z.string().optional(),
    forceFreshAi: z.boolean().optional(),
  })
  .optional();
