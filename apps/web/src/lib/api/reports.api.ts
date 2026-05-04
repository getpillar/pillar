import { api } from "./core";

// Progress Report API
export const progressReportApi = {
  weekly: (projectId: string, params?: Record<string, string>) =>
    api.get(`/reports/projects/${projectId}/weekly`, { params }),
  monthly: (projectId: string, params?: Record<string, string>) =>
    api.get(`/reports/projects/${projectId}/monthly`, { params }),
};
