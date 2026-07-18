import { api } from "@/lib/api/core";
import type {
  CreateWorkerCertificationInput,
  UpdateWorkerCertificationInput,
} from "@pillar/shared";

export const complianceApi = {
  // Worker Certifications
  getWorkerCertifications: (workerId: string) =>
    api.get(`/worker-certifications/worker/${workerId}`),
  getWorkerCertification: (id: string) =>
    api.get(`/worker-certifications/${id}`),
  getExpiringWorkerCertifications: () =>
    api.get("/worker-certifications/expiring"),
  createWorkerCertification: (data: CreateWorkerCertificationInput) =>
    api.post("/worker-certifications", data),
  updateWorkerCertification: (
    id: string,
    data: UpdateWorkerCertificationInput,
  ) => api.patch(`/worker-certifications/${id}`, data),
  deleteWorkerCertification: (id: string) =>
    api.delete(`/worker-certifications/${id}`),

  // Unified Compliance Dashboard & Alerts
  getDashboardSummary: () => api.get("/compliance/dashboard"),
  getAlerts: (params?: Record<string, string>) =>
    api.get("/compliance/alerts", { params }),
  acknowledgeAlert: (id: string) =>
    api.post(`/compliance/alerts/${id}/acknowledge`),
  dismissAlert: (id: string) => api.post(`/compliance/alerts/${id}/dismiss`),
  triggerScan: () => api.post("/compliance/scan"),
};
