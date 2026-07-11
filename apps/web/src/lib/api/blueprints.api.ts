import { api } from "@/lib/api/core";

export const blueprintsApi = {
  listApproved: (projectId: string) =>
    api.get(`/blueprints/projects/${projectId}`),
  listPins: (documentVersionId: string) =>
    api.get(`/blueprints/pins/${documentVersionId}`),
  createPin: (data: Record<string, unknown>) =>
    api.post("/blueprints/pins", data),
  updatePin: (id: string, data: Record<string, unknown>) =>
    api.patch(`/blueprints/pins/${id}`, data),
  deletePin: (id: string) => api.delete(`/blueprints/pins/${id}`),
};
