import { api } from "@/lib/api/core";
import type {
  CreateChangeOrderInput,
  UpdateChangeOrderInput,
  CreateChangeOrderItemInput,
} from "@pillar/shared";

// Change Order API
export const changeOrderApi = {
  listByProject: (projectId: string, params?: Record<string, string>) =>
    api.get(`/change-orders/projects/${projectId}`, { params }),
  getBudgetVariance: (projectId: string) =>
    api.get(`/change-orders/projects/${projectId}/budget-variance`),
  get: (id: string) => api.get(`/change-orders/${id}`),
  create: (data: CreateChangeOrderInput) => api.post("/change-orders", data),
  update: (id: string, data: UpdateChangeOrderInput) =>
    api.patch(`/change-orders/${id}`, data),
  submit: (id: string) => api.post(`/change-orders/${id}/submit`),
  approve: (id: string, data?: { approvedCost?: number }) =>
    api.post(`/change-orders/${id}/approve`, data || {}),
  reject: (id: string, data: { reason: string }) =>
    api.post(`/change-orders/${id}/reject`, data),
  addItem: (id: string, data: CreateChangeOrderItemInput) =>
    api.post(`/change-orders/${id}/items`, data),
  removeItem: (id: string, itemId: string) =>
    api.delete(`/change-orders/${id}/items/${itemId}`),
  delete: (id: string) => api.delete(`/change-orders/${id}`),
};
