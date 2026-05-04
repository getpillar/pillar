import { api } from "./core";

// Equipment API
export const equipmentApi = {
  list: (params?: Record<string, string>) => api.get("/equipment", { params }),
  get: (id: string) => api.get(`/equipment/${id}`),
  create: (data: Record<string, unknown>) => api.post("/equipment", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/equipment/${id}`, data),
  checkout: (id: string, data: Record<string, unknown>) =>
    api.post(`/equipment/${id}/checkout`, data),
  checkin: (id: string, data: Record<string, unknown>) =>
    api.post(`/equipment/${id}/checkin`, data),
  history: (id: string) => api.get(`/equipment/${id}/history`),
};
