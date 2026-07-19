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
