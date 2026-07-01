import { api } from "./core";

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
};
