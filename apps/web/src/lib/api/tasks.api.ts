import { api } from "@/lib/api/core";

// Tasks API
export const tasksApi = {
  create: (data: Record<string, unknown>) => api.post("/tasks", data),
  bulkCreate: (data: Record<string, unknown>[]) =>
    api.post("/tasks/bulk-import", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/tasks/${id}`, data),
  delete: (id: string) => api.delete(`/tasks/${id}`),
  complete: (id: string) => api.post(`/tasks/${id}/complete`),
};
