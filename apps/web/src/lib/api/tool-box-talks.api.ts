import { api } from "@/lib/api/core";
import type {
  CreateToolBoxTalkInput,
  UpdateToolBoxTalkInput,
} from "@pillar/shared";

export const toolBoxTalkApi = {
  getTemplates: () => api.get("/tool-box-talks/templates"),
  getByProject: (projectId: string, params?: Record<string, string>) =>
    api.get(`/tool-box-talks/projects/${projectId}`, { params }),
  get: (id: string) => api.get(`/tool-box-talks/${id}`),
  create: (data: CreateToolBoxTalkInput) => api.post("/tool-box-talks", data),
  createFromTemplate: (templateTopic: string, data: CreateToolBoxTalkInput) =>
    api.post(`/tool-box-talks/from-template/${templateTopic}`, data),
  update: (id: string, data: UpdateToolBoxTalkInput) =>
    api.patch(`/tool-box-talks/${id}`, data),
  start: (id: string) => api.post(`/tool-box-talks/${id}/start`),
  complete: (id: string) => api.post(`/tool-box-talks/${id}/complete`),
  delete: (id: string) => api.delete(`/tool-box-talks/${id}`),
  addAttendee: (id: string, data: Record<string, unknown>) =>
    api.post(`/tool-box-talks/${id}/attendees`, data),
  bulkAddAttendees: (id: string, data: Record<string, unknown>) =>
    api.post(`/tool-box-talks/${id}/attendees/bulk`, data),
  removeAttendee: (id: string, attendeeId: string) =>
    api.delete(`/tool-box-talks/${id}/attendees/${attendeeId}`),
};
