import { api } from "@/lib/api/core.js";

export const CashFlowApi = {
  getLatestForecast: async (projectId: string) => {
    return api.get(`/finance/projects/${projectId}/cash-flow`);
  },

  generateForecast: async (projectId: string) => {
    return api.post(`/finance/projects/${projectId}/cash-flow/generate`);
  },
};
