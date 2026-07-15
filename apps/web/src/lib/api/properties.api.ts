import { api } from "./core";
import type {
  Tower,
  Floor,
  Unit,
  UnitPricing,
  CreateTowerInput,
  UpdateTowerInput,
  CreateFloorInput,
  UpdateFloorInput,
  CreateUnitInput,
  UpdateUnitInput,
  CreateUnitPricingInput,
  UpdateUnitPricingInput,
} from "@pillar/shared";

export const propertiesApi = {
  // Towers
  getTowers: (projectId: string) =>
    api.get<{ data: Tower[] }>(`/projects/${projectId}/towers`),
  getTower: (towerId: string) => api.get<Tower>(`/towers/${towerId}`),
  createTower: (projectId: string, data: CreateTowerInput) =>
    api.post<{ data: Tower }>(`/projects/${projectId}/properties/towers`, data),
  generateTower: (
    projectId: string,
    data: import("@pillar/shared").GenerateTowerInput,
  ) =>
    api.post<{ data: Tower }>(`/projects/${projectId}/towers/generate`, data),
  updateTower: (towerId: string, data: UpdateTowerInput) =>
    api.patch<Tower>(`/towers/${towerId}`, data),
  deleteTower: (towerId: string) =>
    api.delete<{ success: true }>(`/towers/${towerId}`),

  // Floors
  getFloors: (towerId: string) =>
    api.get<{ data: Floor[] }>(`/properties/towers/${towerId}/floors`),
  createFloor: (towerId: string, data: CreateFloorInput) =>
    api.post<{ data: Floor }>(`/properties/towers/${towerId}/floors`, data),
  bulkCreateFloors: (towerId: string, data: CreateFloorInput[]) =>
    api.post<{ count: number }>(`/towers/${towerId}/floors/bulk`, data),
  updateFloor: (floorId: string, data: UpdateFloorInput) =>
    api.patch<Floor>(`/floors/${floorId}`, data),
  deleteFloor: (floorId: string) =>
    api.delete<{ success: true }>(`/floors/${floorId}`),

  // Units
  getUnits: (floorId: string) =>
    api.get<{ data: Unit[] }>(`/properties/floors/${floorId}/units`),
  getProjectUnitsAvailability: (projectId: string) =>
    api.get<{ data: Unit[] }>(`/projects/${projectId}/properties/availability`),
  getUnit: (unitId: string) => api.get<Unit>(`/units/${unitId}`),
  createUnit: (floorId: string, data: CreateUnitInput) =>
    api.post<{ data: Unit }>(`/properties/floors/${floorId}/units`, data),
  bulkCreateUnits: (floorId: string, data: CreateUnitInput[]) =>
    api.post<{ count: number }>(`/floors/${floorId}/units/bulk`, data),
  updateUnit: (unitId: string, data: UpdateUnitInput) =>
    api.patch<Unit>(`/units/${unitId}`, data),
  deleteUnit: (unitId: string) =>
    api.delete<{ success: true }>(`/units/${unitId}`),

  // Unit Pricing
  addUnitPricing: (unitId: string, data: CreateUnitPricingInput) =>
    api.post<UnitPricing>(`/units/${unitId}/pricing`, data),
  updateUnitPricing: (pricingId: string, data: UpdateUnitPricingInput) =>
    api.patch<UnitPricing>(`/units/pricing/${pricingId}`, data),
  removeUnitPricing: (pricingId: string) =>
    api.delete<{ success: true }>(`/units/pricing/${pricingId}`),
};
