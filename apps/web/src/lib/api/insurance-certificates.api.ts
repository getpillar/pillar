import { api } from "@/lib/api/core";
import type {
  CreateInsuranceCertificateInput,
  UpdateInsuranceCertificateInput,
} from "@pillar/shared";

export const insuranceCertificateApi = {
  list: (params?: Record<string, string>) =>
    api.get("/insurance-certificates", { params }),
  get: (id: string) => api.get(`/insurance-certificates/${id}`),
  getByProject: (projectId: string) =>
    api.get(`/insurance-certificates/project/${projectId}`),
  getBySubcontractor: (subcontractorId: string) =>
    api.get(`/insurance-certificates/subcontractor/${subcontractorId}`),
  getExpiring: () => api.get("/insurance-certificates/expiring"),
  create: (data: CreateInsuranceCertificateInput) =>
    api.post("/insurance-certificates", data),
  update: (id: string, data: UpdateInsuranceCertificateInput) =>
    api.patch(`/insurance-certificates/${id}`, data),
  delete: (id: string) => api.delete(`/insurance-certificates/${id}`),
  requestRenewal: (id: string) =>
    api.post(`/insurance-certificates/${id}/request-renewal`),
};
