// Document Types
export type DocumentFolderType =
  | "folder"
  | "file"
  | "blueprint"
  | "contract"
  | "invoice"
  | "other";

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

export interface CreateDocumentInput {
  projectId: string;
  folderId?: string | null;
  name: string;
  type: DocumentFolderType;
  mimeType?: string | null;
  sizeBytes?: number | null;
  storagePath?: string | null;
  version?: number;
  tags?: string[];
}

export type UpdateDocumentInput = Partial<CreateDocumentInput>;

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
