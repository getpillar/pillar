import { api } from "@/lib/api/core";
import type {
  CreateDocumentInput,
  UpdateDocumentInput,
  CreateDocumentVersionInput,
  CreateDocumentApprovalInput,
  UpdateDocumentApprovalInput,
} from "@pillar/shared";

// Document Management API
export const documentApi = {
  list: (projectId: string, folderId?: string) =>
    api.get(`/documents/projects/${projectId}`, { params: { folderId } }),
  get: (id: string) => api.get(`/documents/${id}`),
  create: (data: CreateDocumentInput) => api.post("/documents", data),
  uploadFile: (formData: FormData) =>
    api.post("/documents/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    }),
  uploadVersion: (documentId: string, formData: FormData) =>
    api.post(`/documents/${documentId}/versions`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    }),
  getDownloadUrl: (id: string, versionNumber?: number) =>
    versionNumber
      ? `/api/v1/documents/${id}/versions/${versionNumber}/download`
      : `/api/v1/documents/${id}/download`,
  update: (id: string, data: UpdateDocumentInput) =>
    api.patch(`/documents/${id}`, data),
  delete: (id: string) => api.delete(`/documents/${id}`),
};

// Document Version Control & Approval API
export const documentVersionApi = {
  listVersions: (documentId: string) =>
    api.get(`/document-versions/versions/documents/${documentId}`),
  createVersion: (data: CreateDocumentVersionInput) =>
    api.post("/document-versions/versions", data),
  checkout: (documentId: string) =>
    api.post(`/document-versions/versions/checkout/${documentId}`),
  checkin: (documentId: string) =>
    api.post(`/document-versions/versions/checkin/${documentId}`),
  deleteVersion: (id: string) =>
    api.delete(`/document-versions/versions/${id}`),
  listApprovals: (documentId: string) =>
    api.get(`/document-versions/approvals/documents/${documentId}`),
  createApproval: (data: CreateDocumentApprovalInput) =>
    api.post("/document-versions/approvals", data),
  updateApproval: (id: string, data: UpdateDocumentApprovalInput) =>
    api.patch(`/document-versions/approvals/${id}`, data),
};

// Document Approval Bottleneck Analytics API
export const documentBottleneckApi = {
  getSummary: (projectId?: string) =>
    api.get("/documents/approvals/bottlenecks", {
      params: projectId ? { projectId } : undefined,
    }),
  sendReminders: (projectId?: string) =>
    api.post("/documents/approvals/remind", null, {
      params: projectId ? { projectId } : undefined,
    }),
};
