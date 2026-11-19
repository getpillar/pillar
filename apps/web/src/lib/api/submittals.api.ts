import { api } from "@/lib/api/core";
import type {
  CreateSubmittalInput,
  UpdateSubmittalInput,
} from "@pillar/shared";

export const submittalsApi = {
  listByProject: (projectId: string) =>
    api.get(`/submittals/projects/${projectId}`),
  get: (id: string) => api.get(`/submittals/${id}`),
  create: (data: CreateSubmittalInput) => api.post("/submittals", data),
  update: (id: string, data: UpdateSubmittalInput) =>
    api.patch(`/submittals/${id}`, data),
  delete: (id: string) => api.delete(`/submittals/${id}`),

  // Workflow API
  submit: (id: string) => api.post(`/submittals/${id}/submit`),
  takeApprovalAction: (
    id: string,
    stepId: string,
    data: { action: string; comments?: string; officialResponse?: string },
  ) => api.post(`/submittals/${id}/approval-steps/${stepId}/action`, data),
  createRevision: (id: string, data?: { notes?: string }) =>
    api.post(`/submittals/${id}/revisions`, data),
  getHistory: (id: string) => api.get(`/submittals/${id}/history`),
  addDistribution: (
    id: string,
    data: { userId?: string; email?: string; role?: string },
  ) => api.post(`/submittals/${id}/distribution`, data),
  removeDistribution: (distId: string) =>
    api.delete(`/submittals/distribution/${distId}`),

  // Attachments (GAP-01)
  getAttachments: (submittalId: string) =>
    api.get(`/submittals/${submittalId}/attachments`),
  uploadAttachment: (submittalId: string, file: File, description?: string) => {
    const formData = new FormData();
    formData.append("file", file);
    if (description) formData.append("description", description);
    return api.post(`/submittals/${submittalId}/attachments`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
  deleteAttachment: (submittalId: string, attachmentId: string) =>
    api.delete(`/submittals/${submittalId}/attachments/${attachmentId}`),
  getAttachmentDownloadUrl: (submittalId: string, attachmentId: string) =>
    `/api/v1/submittals/${submittalId}/attachments/${attachmentId}/download`,
};
