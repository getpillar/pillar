import { api } from "@/lib/api/core";
import type {
  FuelLog,
  FuelSummary,
  MileageLog,
  MileageSummary,
  CreateFuelLogInput,
  UpdateFuelLogInput,
  CreateMileageLogInput,
  UpdateMileageLogInput,
} from "@pillar/shared";

interface PagedResponse<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export const fuelMileageApi = {
  // ── Fuel Logs ──────────────────────────────────────────────────────────────

  /** List fuel logs for a specific equipment item */
  getFuelLogsByEquipment: async (
    equipmentId: string,
    params?: {
      from?: string;
      to?: string;
      fuelType?: string;
      page?: number;
      limit?: number;
    },
  ): Promise<PagedResponse<FuelLog>> => {
    const res = await api.get<PagedResponse<FuelLog>>(
      `/fuel-logs/equipment/${equipmentId}`,
      { params },
    );
    return res.data;
  },

  /** List fuel logs for a project */
  getFuelLogsByProject: async (
    projectId: string,
    params?: { from?: string; to?: string; page?: number; limit?: number },
  ): Promise<PagedResponse<FuelLog>> => {
    const res = await api.get<PagedResponse<FuelLog>>(
      `/fuel-logs/projects/${projectId}`,
      { params },
    );
    return res.data;
  },

  /** Aggregate fuel summary for one equipment item */
  getFuelSummaryByEquipment: async (
    equipmentId: string,
  ): Promise<FuelSummary> => {
    const res = await api.get<{ data: FuelSummary }>(
      `/fuel-logs/summary/equipment/${equipmentId}`,
    );
    return res.data.data;
  },

  /** Project-level fuel summary */
  getFuelSummaryByProject: async (projectId: string): Promise<FuelSummary> => {
    const res = await api.get<{ data: FuelSummary }>(
      `/fuel-logs/summary/projects/${projectId}`,
    );
    return res.data.data;
  },

  /** Create a fuel log */
  createFuelLog: async (data: CreateFuelLogInput): Promise<FuelLog> => {
    const res = await api.post<{ data: FuelLog }>("/fuel-logs", data);
    return res.data.data;
  },

  /** Update a fuel log */
  updateFuelLog: async (
    id: string,
    data: UpdateFuelLogInput,
  ): Promise<FuelLog> => {
    const res = await api.patch<{ data: FuelLog }>(`/fuel-logs/${id}`, data);
    return res.data.data;
  },

  /** Delete a fuel log */
  deleteFuelLog: async (id: string): Promise<void> => {
    await api.delete(`/fuel-logs/${id}`);
  },

  // ── Mileage Logs ───────────────────────────────────────────────────────────

  /** List mileage logs for a vehicle */
  getMileageLogsByEquipment: async (
    equipmentId: string,
    params?: {
      from?: string;
      to?: string;
      tripType?: string;
      page?: number;
      limit?: number;
    },
  ): Promise<PagedResponse<MileageLog>> => {
    const res = await api.get<PagedResponse<MileageLog>>(
      `/mileage-logs/equipment/${equipmentId}`,
      { params },
    );
    return res.data;
  },

  /** List mileage logs for a project */
  getMileageLogsByProject: async (
    projectId: string,
    params?: { from?: string; to?: string; page?: number; limit?: number },
  ): Promise<PagedResponse<MileageLog>> => {
    const res = await api.get<PagedResponse<MileageLog>>(
      `/mileage-logs/projects/${projectId}`,
      { params },
    );
    return res.data;
  },

  /** Annual mileage summary for tax reporting */
  getMileageSummaryYearly: async (year?: number): Promise<MileageSummary> => {
    const res = await api.get<{ data: MileageSummary }>(
      "/mileage-logs/summary/yearly",
      {
        params: year ? { year } : {},
      },
    );
    return res.data.data;
  },

  /** Create a mileage log */
  createMileageLog: async (
    data: CreateMileageLogInput,
  ): Promise<MileageLog> => {
    const res = await api.post<{ data: MileageLog }>("/mileage-logs", data);
    return res.data.data;
  },

  /** Update a mileage log */
  updateMileageLog: async (
    id: string,
    data: UpdateMileageLogInput,
  ): Promise<MileageLog> => {
    const res = await api.patch<{ data: MileageLog }>(
      `/mileage-logs/${id}`,
      data,
    );
    return res.data.data;
  },

  /** Delete a mileage log */
  deleteMileageLog: async (id: string): Promise<void> => {
    await api.delete(`/mileage-logs/${id}`);
  },
};
