import { api } from "@/lib/api/core";
import type {
  CreateEquipmentInput,
  UpdateEquipmentInput,
  EquipmentCheckoutInput,
  EquipmentCheckinInput,
} from "@pillar/shared";

// Equipment API
export const equipmentApi = {
  list: (params?: Record<string, string>) => api.get("/equipment", { params }),
  get: (id: string) => api.get(`/equipment/${id}`),
  create: (data: CreateEquipmentInput) => api.post("/equipment", data),
  update: (id: string, data: UpdateEquipmentInput) =>
    api.patch(`/equipment/${id}`, data),
  checkout: (id: string, data: EquipmentCheckoutInput) =>
    api.post(`/equipment/${id}/checkout`, data),
  checkin: (id: string, data: EquipmentCheckinInput) =>
    api.post(`/equipment/${id}/checkin`, data),
  history: (id: string) => api.get(`/equipment/${id}/history`),
};
