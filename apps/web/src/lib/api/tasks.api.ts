import { api } from "@/lib/api/core";
import type { CreateTaskInput, UpdateTaskInput } from "@pillar/shared";

// Tasks API
export const tasksApi = {
  create: (data: CreateTaskInput) => api.post("/tasks", data),
  bulkCreate: (data: CreateTaskInput[]) => api.post("/tasks/bulk-import", data),
  update: (id: string, data: UpdateTaskInput) =>
    api.patch(`/tasks/${id}`, data),
  delete: (id: string) => api.delete(`/tasks/${id}`),
  complete: (id: string) => api.post(`/tasks/${id}/complete`),
};
