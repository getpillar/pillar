import { api } from "@/lib/api/core";
import type {
  CreateBlueprintPinInput,
  UpdateBlueprintPinInput,
} from "@pillar/shared";

export const blueprintsApi = {
  listApproved: (projectId: string) =>
    api.get(`/blueprints/projects/${projectId}`),
  listPins: (documentVersionId: string) =>
    api.get(`/blueprints/pins/${documentVersionId}`),
  createPin: (data: CreateBlueprintPinInput) =>
    api.post("/blueprints/pins", data),
  updatePin: (id: string, data: UpdateBlueprintPinInput) =>
    api.patch(`/blueprints/pins/${id}`, data),
  deletePin: (id: string) => api.delete(`/blueprints/pins/${id}`),
};
