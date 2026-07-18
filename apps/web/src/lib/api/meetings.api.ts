import { api } from "@/lib/api/core";
import type {
  CreateMeetingMinutesInput,
  UpdateMeetingMinutesInput,
  CreateMeetingActionItemInput,
  UpdateMeetingActionItemInput,
} from "@pillar/shared";

export const meetingsApi = {
  list: (projectId: string, params?: Record<string, string>) =>
    api.get(`/meetings/projects/${projectId}`, { params }),
  get: (id: string) => api.get(`/meetings/${id}`),
  create: (data: CreateMeetingMinutesInput) => api.post("/meetings", data),
  update: (id: string, data: UpdateMeetingMinutesInput) =>
    api.patch(`/meetings/${id}`, data),
  delete: (id: string) => api.delete(`/meetings/${id}`),
  publish: (id: string) => api.post(`/meetings/${id}/publish`),

  // Action Items
  createActionItem: (id: string, data: CreateMeetingActionItemInput) =>
    api.post(`/meetings/${id}/actions`, data),
  updateActionItem: (
    id: string,
    actionId: string,
    data: UpdateMeetingActionItemInput,
  ) => api.patch(`/meetings/${id}/actions/${actionId}`, data),
  deleteActionItem: (id: string, actionId: string) =>
    api.delete(`/meetings/${id}/actions/${actionId}`),
};
