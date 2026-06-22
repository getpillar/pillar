import { z } from "zod";

// ── Document Version ─────────────────────────────────────────────────────────

export const documentVersionSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  documentId: z.string().uuid(),
  versionNumber: z.number().int(),
  fileName: z.string(),
  storagePath: z.string().nullable(),
  mimeType: z.string().nullable(),
  sizeBytes: z.number().nullable(),
  changeNotes: z.string().nullable(),
  annotations: z.any().default([]),
  uploadedBy: z.string().uuid(),
  createdAt: z.coerce.date(),
});

export type DocumentVersion = z.infer<typeof documentVersionSchema>;

export const createDocumentVersionSchema = z.object({
  documentId: z.string().uuid(),
  fileName: z.string().min(1),
  storagePath: z.string().optional().nullable(),
  mimeType: z.string().optional().nullable(),
  sizeBytes: z.number().int().optional().nullable(),
  changeNotes: z.string().optional().nullable(),
  annotations: z.any().optional().default([]),
});

export type CreateDocumentVersionInput = z.infer<
  typeof createDocumentVersionSchema
>;

// ── Document Approval ────────────────────────────────────────────────────────

export const APPROVAL_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "revise",
] as const;

export const REVIEWER_ROLES = [
  "architect",
  "engineer",
  "owner",
  "pm",
  "consultant",
] as const;

export const documentApprovalSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  documentId: z.string().uuid(),
  versionNumber: z.number().int(),
  status: z.enum(APPROVAL_STATUSES),
  reviewerRole: z.string().nullable(),
  reviewerId: z.string().uuid().nullable(),
  reviewedAt: z.coerce.date().nullable(),
  comments: z.string().nullable(),
  stampLabel: z.string().nullable(),
  requestedBy: z.string().uuid(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

export type DocumentApproval = z.infer<typeof documentApprovalSchema>;

export const createDocumentApprovalSchema = z.object({
  documentId: z.string().uuid(),
  versionNumber: z.number().int().min(1),
  reviewerId: z.string().uuid().optional().nullable(),
  reviewerRole: z.string().optional().nullable(),
});

export type CreateDocumentApprovalInput = z.infer<
  typeof createDocumentApprovalSchema
>;

export const updateDocumentApprovalSchema = z.object({
  status: z.enum(APPROVAL_STATUSES),
  comments: z.string().nullable().optional(),
  stampLabel: z.string().nullable().optional(),
});

export type UpdateDocumentApprovalInput = z.infer<
  typeof updateDocumentApprovalSchema
>;
