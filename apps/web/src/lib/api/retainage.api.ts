import { api } from "@/lib/api/core";
import type {
  RetainageRecordDTO,
  RetainageSummary,
  RetainageReleaseDTO,
  RetainageAgingReport,
  CreateRetainageRecordPayload,
  RequestRetainageReleasePayload,
} from "@pillar/shared";

export const retainageApi = {
  getProjectRecords: (
    projectId: string,
    params?: { page?: number; limit?: number },
  ) =>
    api.get<RetainageRecordDTO[]>(`/retainage/projects/${projectId}`, {
      params,
    }),

  getProjectSummary: (projectId: string) =>
    api.get<RetainageSummary>(`/retainage/projects/${projectId}/summary`),

  getRecord: (id: string) => api.get<RetainageRecordDTO>(`/retainage/${id}`),

  createRecord: (data: CreateRetainageRecordPayload) =>
    api.post<RetainageRecordDTO>("/retainage", data),

  requestRelease: (id: string, data: RequestRetainageReleasePayload) =>
    api.post<RetainageReleaseDTO>(`/retainage/${id}/releases`, data),

  getAgingReport: (
    paramsOrProjectId?:
      | string
      | { projectId?: string; page?: number; limit?: number },
  ) => {
    const params =
      typeof paramsOrProjectId === "string"
        ? { projectId: paramsOrProjectId }
        : paramsOrProjectId;
    return api.get<RetainageAgingReport>("/retainage/aging", {
      params,
    });
  },

  approveRelease: (releaseId: string, bypassConditions?: boolean) =>
    api.post<RetainageReleaseDTO>(`/retainage/releases/${releaseId}/approve`, {
      bypassConditions,
    }),

  markReleasePaid: (releaseId: string, data: { checkNumber?: string }) =>
    api.post<RetainageReleaseDTO>(
      `/retainage/releases/${releaseId}/mark-paid`,
      data,
    ),
};
