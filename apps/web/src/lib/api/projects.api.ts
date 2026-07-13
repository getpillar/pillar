import { api } from "@/lib/api/core";
import type {
  ProjectSummary,
  ProjectHealthResult,
  ScopeCreepData,
} from "@pillar/shared";

// Projects API
export const projectsApi = {
  list: (params?: Record<string, string>) => api.get("/projects", { params }),
  get: (id: string) => api.get(`/projects/${id}`),
  create: (data: Record<string, unknown>) => api.post("/projects", data),
  bulkCreate: (data: Record<string, unknown>[]) =>
    api.post("/projects/bulk-import", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/projects/${id}`, data),
  delete: (id: string) => api.delete(`/projects/${id}`),
  getDashboard: (id: string) =>
    api.get<{ data: ProjectSummary }>(`/projects/${id}/dashboard`),
  getHealth: (id: string) =>
    api.get<{ data: ProjectHealthResult }>(`/projects/${id}/health`),
  getScopeCreep: (id: string) =>
    api.get<{ data: ScopeCreepData }>(`/projects/${id}/scope-creep`),
};

// Project Updates API
export const projectUpdatesApi = {
  list: (projectId: string, params?: Record<string, string>) =>
    api.get(`/projects/${projectId}/updates`, { params }),
  create: (projectId: string, data: Record<string, unknown>) =>
    api.post(`/projects/${projectId}/updates`, data),
};
