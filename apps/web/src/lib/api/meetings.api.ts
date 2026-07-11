import { api } from "@/lib/api/core";

export const meetingsApi = {
  list: (projectId: string, params?: Record<string, string>) =>
    api.get(`/meetings/projects/${projectId}`, { params }),
  get: (id: string) => api.get(`/meetings/${id}`),
  create: (data: Record<string, unknown>) => api.post("/meetings", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/meetings/${id}`, data),
  delete: (id: string) => api.delete(`/meetings/${id}`),
  publish: (id: string) => api.post(`/meetings/${id}/publish`),

  // Action Items
  createActionItem: (id: string, data: Record<string, unknown>) =>
    api.post(`/meetings/${id}/actions`, data),
  updateActionItem: (
    id: string,
    actionId: string,
    data: Record<string, unknown>,
  ) => api.patch(`/meetings/${id}/actions/${actionId}`, data),
  deleteActionItem: (id: string, actionId: string) =>
    api.delete(`/meetings/${id}/actions/${actionId}`),
};
