import { api } from "@/lib/api/core";
import type {
  CreateSubcontractorInput,
  UpdateSubcontractorInput,
} from "@pillar/shared";

export const subcontractorApi = {
  list: (params?: Record<string, string>) =>
    api.get("/subcontractors", { params }),
  get: (id: string) => api.get(`/subcontractors/${id}`),
  create: (data: CreateSubcontractorInput) => api.post("/subcontractors", data),
  update: (id: string, data: UpdateSubcontractorInput) =>
    api.patch(`/subcontractors/${id}`, data),
  delete: (id: string) => api.delete(`/subcontractors/${id}`),
  getTrades: () => api.get("/subcontractors/trades/list"),
  getExpiringCompliance: () => api.get("/subcontractors/compliance/expiring"),
  prequalify: (id: string, data: Record<string, unknown>) =>
    api.post(`/subcontractors/${id}/prequalify`, data),
  getPrequalStatus: (id: string) => api.get(`/subcontractors/${id}/prequalify`),
  getScorecard: (id: string) => api.get(`/subcontractors/${id}/scorecard`),
};
