import { z } from "zod";

// ── Blueprint Cache Metadata ─────────────────────────────────────────────────
export const blueprintCacheEntrySchema = z.object({
  id: z.string().uuid(),
  documentId: z.string().uuid(),
  documentVersionId: z.string().uuid(),
  versionNumber: z.number().int(),
  fileName: z.string(),
  storagePath: z.string(),
  mimeType: z.string().nullable(),
  sizeBytes: z.number().nullable(),
  stampLabel: z.string().nullable(),        // "Approved for Construction"
  projectId: z.string().uuid(),
  projectName: z.string(),
  approvedAt: z.coerce.date().nullable(),
});

export type BlueprintCacheEntry = z.infer<typeof blueprintCacheEntrySchema>;

// ── Blueprint Pin (annotation on a cached sheet) ─────────────────────────────
export const blueprintPinSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string(),
  documentVersionId: z.string().uuid(),
  pageNumber: z.number().int().min(1),
  xPercent: z.number().min(0).max(100),     // Position as % of page width
  yPercent: z.number().min(0).max(100),     // Position as % of page height
  label: z.string().max(500),
  color: z.string().max(7).optional(),      // Hex color, e.g. "#FF0000"
  createdBy: z.string().uuid(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

export type BlueprintPin = z.infer<typeof blueprintPinSchema>;

export const createBlueprintPinSchema = z.object({
  documentVersionId: z.string().uuid(),
  pageNumber: z.number().int().min(1),
  xPercent: z.number().min(0).max(100),
  yPercent: z.number().min(0).max(100),
  label: z.string().min(1).max(500),
  color: z.string().max(7).optional(),
});

export type CreateBlueprintPinInput = z.infer<typeof createBlueprintPinSchema>;

export const updateBlueprintPinSchema = z.object({
  label: z.string().min(1).max(500).optional(),
  color: z.string().max(7).optional(),
  xPercent: z.number().min(0).max(100).optional(),
  yPercent: z.number().min(0).max(100).optional(),
});

export type UpdateBlueprintPinInput = z.infer<typeof updateBlueprintPinSchema>;
