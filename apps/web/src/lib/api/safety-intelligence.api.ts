import { api } from "@/lib/api/core";
import type { SafetyRiskSnapshot } from "@pillar/shared";

export const safetyIntelligenceApi = {
  getDashboard: async (projectId: string) => {
    const res = await api.get<{ data: SafetyRiskSnapshot }>(
      `/safety-intelligence/project/${projectId}/dashboard`,
    );
    return res.data.data;
  },

  getTrends: async (projectId: string) => {
    const res = await api.get<{ data: SafetyRiskSnapshot[] }>(
      `/safety-intelligence/project/${projectId}/trends`,
    );
    return res.data.data;
  },

  generateSnapshot: async (projectId: string) => {
    const res = await api.post<{ data: SafetyRiskSnapshot }>(
      `/safety-intelligence/project/${projectId}/snapshot`,
    );
    return res.data.data;
  },
};
