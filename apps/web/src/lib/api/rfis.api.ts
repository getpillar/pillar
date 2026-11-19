import { api } from "@/lib/api/core";

// RFI (Request for Information) API
export const rfiApi = {
  listByProject: (projectId: string, params?: Record<string, string>) =>
    api.get(`/rfis/projects/${projectId}`, { params }),
  get: (id: string) => api.get(`/rfis/${id}`),
  create: (data: Record<string, unknown>) => api.post("/rfis", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch(`/rfis/${id}`, data),
  submit: (id: string) => api.post(`/rfis/${id}/submit`),
  respond: (id: string, data: { response: string; isOfficial?: boolean }) =>
    api.post(`/rfis/${id}/respond`, data),
  close: (id: string, data?: { officialAnswer?: string }) =>
    api.post(`/rfis/${id}/close`, data || {}),
  voidRfi: (id: string) => api.post(`/rfis/${id}/void`),
  delete: (id: string) => api.delete(`/rfis/${id}`),

  // Routing Rules
  getRoutingRules: (projectId: string) =>
    api.get(`/rfis/${projectId}/rfis/routing-rules`),
  createRoutingRule: (
    projectId: string,
    data: {
      specSection: string;
      assigneeId: string;
      defaultBallInCourt?: string;
    },
  ) => api.post(`/rfis/${projectId}/rfis/routing-rules`, data),
  deleteRoutingRule: (projectId: string, ruleId: string) =>
    api.delete(`/rfis/${projectId}/rfis/routing-rules/${ruleId}`),

  // Attachments (GAP-01)
  getAttachments: (rfiId: string) => api.get(`/rfis/${rfiId}/attachments`),
  uploadAttachment: (rfiId: string, file: File, description?: string) => {
    const formData = new FormData();
    formData.append("file", file);
    if (description) formData.append("description", description);
    return api.post(`/rfis/${rfiId}/attachments`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
  deleteAttachment: (rfiId: string, attachmentId: string) =>
    api.delete(`/rfis/${rfiId}/attachments/${attachmentId}`),
  getAttachmentDownloadUrl: (rfiId: string, attachmentId: string) =>
    `/api/v1/rfis/${rfiId}/attachments/${attachmentId}/download`,
};
