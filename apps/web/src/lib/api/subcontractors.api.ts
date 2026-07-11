import { api } from "@/lib/api/core";

export const subcontractorApi = {
  list: (params?: Record<string, string>) =>
    api.get("/subcontractors", { params }),
  get: (id: string) => api.get(`/subcontractors/${id}`),
  create: (data: Record<string, unknown>) => api.post("/subcontractors", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/subcontractors/${id}`, data),
  delete: (id: string) => api.delete(`/subcontractors/${id}`),
  getTrades: () => api.get("/subcontractors/trades/list"),
  getExpiringCompliance: () => api.get("/subcontractors/compliance/expiring"),
};
