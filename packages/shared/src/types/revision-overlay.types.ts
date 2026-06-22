import { z } from "zod";

// ── Revision Comparison Request ──────────────────────────────────────────────
export const revisionComparisonSchema = z.object({
  documentId: z.string().uuid(),
  versionA: z.number().int().min(1), // "Old" version number
  versionB: z.number().int().min(1), // "New" version number
  pageNumber: z.number().int().min(1).default(1),
});

export type RevisionComparisonInput = z.infer<typeof revisionComparisonSchema>;

// ── Version Pair Response ────────────────────────────────────────────────────
export const versionPairSchema = z.object({
  documentId: z.string().uuid(),
  documentName: z.string(),
  versionA: z.object({
    id: z.string().uuid(),
    versionNumber: z.number().int(),
    fileName: z.string(),
    storagePath: z.string().nullable(),
    mimeType: z.string().nullable(),
    sizeBytes: z.number().nullable(),
    changeNotes: z.string().nullable(),
    createdAt: z.coerce.date(),
    uploader: z
      .object({
        id: z.string(),
        name: z.string(),
      })
      .nullable(),
  }),
  versionB: z.object({
    id: z.string().uuid(),
    versionNumber: z.number().int(),
    fileName: z.string(),
    storagePath: z.string().nullable(),
    mimeType: z.string().nullable(),
    sizeBytes: z.number().nullable(),
    changeNotes: z.string().nullable(),
    createdAt: z.coerce.date(),
    uploader: z
      .object({
        id: z.string(),
        name: z.string(),
      })
      .nullable(),
  }),
});

export type VersionPair = z.infer<typeof versionPairSchema>;

// ── Diff Display Options ─────────────────────────────────────────────────────
export const diffOptionsSchema = z.object({
  renderDpi: z.number().int().min(72).max(300).default(150),
  colorThreshold: z.number().int().min(0).max(255).default(30),
  additionColor: z.string().default("rgba(60, 180, 100, 0.5)"),
  deletionColor: z.string().default("rgba(220, 60, 60, 0.5)"),
  showAdditions: z.boolean().default(true),
  showDeletions: z.boolean().default(true),
});

export type DiffOptions = z.infer<typeof diffOptionsSchema>;
