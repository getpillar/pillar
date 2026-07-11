import { api } from "@/lib/api/core";

export const analyticsApi = {
  getSummary: async () => {
    return api.get("/analytics/summary");
  },
  getProjectForecast: async (projectId: string) => {
    return api.get(`/analytics/projects/${projectId}/forecast`);
  },
  generateProjectForecast: async (projectId: string) => {
    return api.post(`/analytics/projects/${projectId}/forecast/generate`);
  },
  getRiskRadar: async (projectId: string) => {
    return api.get(`/analytics/projects/${projectId}/risk-radar`);
  },
  generateRiskRadar: async (projectId: string) => {
    return api.post(`/analytics/projects/${projectId}/risk-radar/generate`);
  },
  getTaskVelocity: async (projectId: string) => {
    return api.get(`/analytics/projects/${projectId}/task-velocity`);
  },
};
