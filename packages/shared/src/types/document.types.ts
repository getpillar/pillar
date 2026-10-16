import { z } from "zod";

// Document Types
export type DocumentFolderType =
  | "folder"
  | "file"
  | "blueprint"
  | "contract"
  | "invoice"
  | "other";

export const documentFolderTypeSchema = z.enum([
  "folder",
  "file",
  "blueprint",
  "contract",
  "invoice",
  "other",
]);

export const createDocumentSchema = z.object({
  projectId: z.string().uuid(),
  folderId: z.string().uuid().optional().nullable(),
  name: z.string().min(1),
  type: documentFolderTypeSchema,
  mimeType: z.string().optional().nullable(),
  sizeBytes: z.number().int().optional().nullable(),
  storagePath: z.string().optional().nullable(),
  version: z.number().int().optional().default(1),
  tags: z.array(z.string()).optional().default([]),
});

export type CreateDocumentInput = z.input<typeof createDocumentSchema>;

export const updateDocumentSchema = z.object({
  name: z.string().min(1).optional(),
  folderId: z.string().uuid().optional().nullable(),
  tags: z.array(z.string()).optional(),
  version: z.number().int().optional(),
});

export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;

export interface ProjectDocument {
  id: string;
  tenantId: string;
  projectId?: string | null;
  folderId?: string | null;
  name: string;
  type: DocumentFolderType;
  mimeType?: string | null;
  sizeBytes?: number | null;
  storagePath?: string | null;
  version: number;
  tags: string[];
  createdBy?: string | null;
  createdAt: Date;
  updatedAt: Date;

  uploader?: { id: string; name: string } | null;
  project?: { id: string; name: string } | null;
}

export interface DocumentApprovalAgingDistribution {
  bucket0To3: number;
  bucket4To7: number;
  bucket8To14: number;
  bucket15Plus: number;
}

export interface ReviewerBottleneckItem {
  reviewerId?: string | null;
  reviewerName?: string | null;
  reviewerRole?: string | null;
  totalPending: number;
  delayedCount: number;
  avgDaysPending: number;
}

export interface DocumentApprovalBottleneckSummary {
  totalPendingCount: number;
  totalResolvedCount: number;
  avgTurnaroundDays: number;
  targetTurnaroundDays: number;
  agingDistribution: DocumentApprovalAgingDistribution;
  reviewerBottlenecks: ReviewerBottleneckItem[];
}

export interface DocumentApprovalBottleneckResponse {
  summary: DocumentApprovalBottleneckSummary;
}

export const bottleneckQuerySchema = z.object({
  projectId: z.string().uuid("Invalid project ID").optional(),
});
export type BottleneckQuery = z.infer<typeof bottleneckQuerySchema>;

export const updatePhotoSchema = z.object({
  caption: z.string().optional(),
  category: z.string().optional(),
  location: z.string().optional(),
  annotations: z
    .array(
      z
        .object({
          id: z.string().optional(),
          type: z
            .enum(["text", "circle", "arrow", "rectangle", "path"])
            .optional(),
          x: z.number().optional(),
          y: z.number().optional(),
          width: z.number().optional(),
          height: z.number().optional(),
          text: z.string().optional(),
          color: z.string().optional(),
        })
        .catchall(z.unknown()),
    )
    .optional(),
});
export type UpdatePhotoInput = z.infer<typeof updatePhotoSchema>;

export const getPhotosByDateQuerySchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(500),
});
export type GetPhotosByDateQuery = z.infer<typeof getPhotosByDateQuerySchema>;

export const listPhotosQuerySchema = z.object({
  category: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type ListPhotosQuery = z.infer<typeof listPhotosQuerySchema>;
