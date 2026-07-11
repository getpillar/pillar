import { api } from "@/lib/api/core";

// Progress Report API
export const progressReportApi = {
  weekly: (projectId: string, params?: Record<string, string>) =>
    api.get(`/reports/projects/${projectId}/weekly`, { params }),
  monthly: (projectId: string, params?: Record<string, string>) =>
    api.get(`/reports/projects/${projectId}/monthly`, { params }),
};

// Weather Delay API
export const weatherDelayApi = {
  listByProject: (projectId: string, params?: Record<string, string>) =>
    api.get(`/weather-delays/projects/${projectId}`, { params }),
  summary: (projectId: string) =>
    api.get(`/weather-delays/projects/${projectId}/summary`),
  get: (id: string) => api.get(`/weather-delays/${id}`),
  create: (data: Record<string, unknown>) => api.post("/weather-delays", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/weather-delays/${id}`, data),
  delete: (id: string) => api.delete(`/weather-delays/${id}`),
};
