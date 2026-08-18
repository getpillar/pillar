import { api } from "@/lib/api/core";
import type {
  LienWaiver,
  CreateLienWaiverInput,
  SignLienWaiverInput,
  ConvertLienWaiverInput,
  RejectLienWaiverInput,
} from "@pillar/shared";

export type { LienWaiver };

export const lienWaiversApi = {
  list: (projectId: string, params?: Record<string, string>) =>
    api.get<{ success: true; data: LienWaiver[] }>(
      `/finance/projects/${projectId}/lien-waivers`,
      { params },
    ),
  get: (id: string) =>
    api.get<{ success: true; data: LienWaiver }>(`/finance/lien-waivers/${id}`),
  create: (projectId: string, data: CreateLienWaiverInput) =>
    api.post<{ success: true; data: LienWaiver }>(
      `/finance/projects/${projectId}/lien-waivers`,
      data,
    ),
  requestSignature: (id: string) =>
    api.post<{ success: true; data: LienWaiver }>(
      `/finance/lien-waivers/${id}/request-signature`,
    ),
  sign: (id: string, data: SignLienWaiverInput) =>
    api.post<{ success: true; data: LienWaiver }>(
      `/finance/lien-waivers/${id}/sign`,
      data,
    ),
  convertToUnconditional: (id: string, data?: ConvertLienWaiverInput) =>
    api.post<{ success: true; data: LienWaiver }>(
      `/finance/lien-waivers/${id}/convert-to-unconditional`,
      data || {},
    ),
  reject: (id: string, data: RejectLienWaiverInput) =>
    api.post<{ success: true; data: LienWaiver }>(
      `/finance/lien-waivers/${id}/reject`,
      data,
    ),
  delete: (id: string) => api.delete(`/finance/lien-waivers/${id}`),
};
