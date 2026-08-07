import { api } from "@/lib/api/core";
import type {
  CreateWeatherDelayInput,
  UpdateWeatherDelayInput,
} from "@pillar/shared";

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
  create: (data: CreateWeatherDelayInput) => api.post("/weather-delays", data),
  update: (id: string, data: UpdateWeatherDelayInput) =>
    api.patch(`/weather-delays/${id}`, data),
  delete: (id: string) => api.delete(`/weather-delays/${id}`),
};

// Daily Report API
export const dailyReportApi = {
  getFieldIntelligence: (
    projectId: string,
    params?: { startDate?: string; endDate?: string },
  ) =>
    api.get(`/daily-reports/projects/${projectId}/field-intelligence`, {
      params,
    }),
  generateExecutiveSummary: (
    projectId: string,
    data?: { startDate?: string; endDate?: string },
  ) => api.post(`/daily-reports/projects/${projectId}/executive-summary`, data),
};
