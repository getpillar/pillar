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
};
