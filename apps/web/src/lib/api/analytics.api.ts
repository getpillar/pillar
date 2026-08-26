import { api } from "@/lib/api/core";
import type { ProjectEVMResponse, PortfolioEVMResponse } from "@pillar/shared";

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
  getProjectEVM: async (projectId: string): Promise<ProjectEVMResponse> => {
    const response = await api.get<
      { data: ProjectEVMResponse } | ProjectEVMResponse
    >(`/analytics/evm/projects/${projectId}`);
    return (
      (response.data as { data?: ProjectEVMResponse }).data ||
      (response.data as ProjectEVMResponse)
    );
  },
  getPortfolioEVM: async (): Promise<PortfolioEVMResponse> => {
    const response = await api.get<
      { data: PortfolioEVMResponse } | PortfolioEVMResponse
    >("/analytics/evm/portfolio");
    return (
      (response.data as { data?: PortfolioEVMResponse }).data ||
      (response.data as PortfolioEVMResponse)
    );
  },
  exportData: async (type: "portfolio" | "expenses" | "subcontractors") => {
    const response = await api.get(`/analytics/export/${type}`, {
      responseType: "blob", // Important for file downloads
    });
    // Create a download link and click it programmatically
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement("a");
    link.href = url;

    // Attempt to parse filename from Content-Disposition header if possible, or fallback
    const disposition = response.headers["content-disposition"];
    let filename = `analytics-${type}.csv`;
    if (disposition && disposition.indexOf("filename=") !== -1) {
      const matches = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/.exec(
        disposition,
      );
      if (matches != null && matches[1]) {
        filename = matches[1].replace(/['"]/g, "");
      }
    }

    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
  },
};
