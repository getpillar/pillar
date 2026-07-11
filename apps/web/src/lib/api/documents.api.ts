import { api } from "@/lib/api/core";

// Document Management API
export const documentApi = {
  list: (projectId: string, folderId?: string) =>
    api.get(`/documents/projects/${projectId}`, { params: { folderId } }),
  get: (id: string) => api.get(`/documents/${id}`),
  create: (data: Record<string, unknown>) => api.post("/documents", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/documents/${id}`, data),
  delete: (id: string) => api.delete(`/documents/${id}`),
};

// Document Version Control & Approval API
export const documentVersionApi = {
  listVersions: (documentId: string) =>
    api.get(`/document-versions/versions/documents/${documentId}`),
  createVersion: (data: Record<string, unknown>) =>
    api.post("/document-versions/versions", data),
  checkout: (documentId: string) =>
    api.post(`/document-versions/versions/checkout/${documentId}`),
  checkin: (documentId: string) =>
    api.post(`/document-versions/versions/checkin/${documentId}`),
  deleteVersion: (id: string) =>
    api.delete(`/document-versions/versions/${id}`),
  listApprovals: (documentId: string) =>
    api.get(`/document-versions/approvals/documents/${documentId}`),
  createApproval: (data: Record<string, unknown>) =>
    api.post("/document-versions/approvals", data),
  updateApproval: (id: string, data: Record<string, unknown>) =>
    api.patch(`/document-versions/approvals/${id}`, data),
};
