import { api } from "@/lib/api/core";

export const submittalsApi = {
  listByProject: (projectId: string) =>
    api.get(`/submittals/projects/${projectId}`),
  get: (id: string) => api.get(`/submittals/${id}`),
  create: (data: Record<string, unknown>) => api.post("/submittals", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/submittals/${id}`, data),
  delete: (id: string) => api.delete(`/submittals/${id}`),
};
