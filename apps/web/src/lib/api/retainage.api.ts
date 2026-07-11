import { api } from "@/lib/api/core";
import type {
  RetainageRecordDTO,
  RetainageSummary,
  RetainageReleaseDTO,
  CreateRetainageRecordPayload,
  RequestRetainageReleasePayload,
} from "@pillar/shared";

export const retainageApi = {
  getProjectRecords: (projectId: string) =>
    api.get<RetainageRecordDTO[]>(`/retainage/project/${projectId}`),

  getProjectSummary: (projectId: string) =>
    api.get<RetainageSummary>(`/retainage/project/${projectId}/summary`),

  getRecord: (id: string) => api.get<RetainageRecordDTO>(`/retainage/${id}`),

  createRecord: (data: CreateRetainageRecordPayload) =>
    api.post<RetainageRecordDTO>("/retainage", data),

  requestRelease: (id: string, data: RequestRetainageReleasePayload) =>
    api.post<RetainageReleaseDTO>(`/retainage/${id}/releases`, data),

  approveRelease: (releaseId: string) =>
    api.post<RetainageReleaseDTO>(`/retainage/releases/${releaseId}/approve`),

  markReleasePaid: (releaseId: string, data: { checkNumber?: string }) =>
    api.post<RetainageReleaseDTO>(
      `/retainage/releases/${releaseId}/mark-paid`,
      data,
    ),
};
