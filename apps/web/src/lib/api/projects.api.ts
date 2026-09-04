import { api } from "@/lib/api/core";
import type {
  ProjectSummary,
  ProjectHealthResult,
  ScopeCreepData,
  CreateProjectInput,
  UpdateProjectInput,
  CreateProjectUpdateInput,
} from "@pillar/shared";

// Projects API
export const projectsApi = {
  list: (params?: Record<string, string>) => api.get("/projects", { params }),
  get: (id: string) => api.get(`/projects/${id}`),
  create: (data: CreateProjectInput) => api.post("/projects", data),
  bulkCreate: (data: CreateProjectInput[]) =>
    api.post("/projects/bulk-import", data),
  update: (id: string, data: UpdateProjectInput) =>
    api.patch(`/projects/${id}`, data),
  delete: (id: string) => api.delete(`/projects/${id}`),
  archive: (id: string) => api.post(`/projects/${id}/archive`),
  unarchive: (id: string, data?: { status?: string }) =>
    api.post(`/projects/${id}/unarchive`, data),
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
  create: (projectId: string, data: CreateProjectUpdateInput) =>
    api.post(`/projects/${projectId}/updates`, data),
};
