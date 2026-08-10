import { api } from "@/lib/api/core";
import type { CreateTaskInput, UpdateTaskInput } from "@pillar/shared";

// Tasks API
export const tasksApi = {
  listByProject: (projectId: string) => api.get(`/tasks/projects/${projectId}`),
  create: (data: CreateTaskInput) => api.post("/tasks", data),
  bulkCreate: (data: CreateTaskInput[]) => api.post("/tasks/bulk-import", data),
  update: (id: string, data: UpdateTaskInput) =>
    api.patch(`/tasks/${id}`, data),
  updateProgress: (id: string, progressPercent: number) =>
    api.patch(`/tasks/${id}/progress`, { progressPercent }),
  updateDates: (id: string, startDate?: string, dueDate?: string) =>
    api.patch(`/timeline/tasks/${id}/dates`, { startDate, dueDate }),
  updateDependencies: (id: string, dependsOn: string[]) =>
    api.patch(`/timeline/tasks/${id}/dependencies`, { dependsOn }),
  getCriticalPath: (projectId: string) =>
    api.get(`/timeline/projects/${projectId}/critical-path`),
  getCpm: (projectId: string) => api.get(`/tasks/projects/${projectId}/cpm`),
  getBaselines: (projectId: string) =>
    api.get(`/tasks/projects/${projectId}/baselines`),
  captureBaseline: (
    projectId: string,
    data: { name: string; description?: string },
  ) => api.post(`/tasks/projects/${projectId}/baselines`, data),
  compareBaseline: (projectId: string, baselineId: string) =>
    api.get(`/tasks/projects/${projectId}/baselines/${baselineId}/compare`),
  delete: (id: string) => api.delete(`/tasks/${id}`),
  complete: (id: string) => api.post(`/tasks/${id}/complete`),
};
