import { api } from "./core";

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
