import { api } from "@/lib/api/core";
import type {
  Worker,
  WorkerSkill,
  CreateWorkerInput,
  UpdateWorkerInput,
  CreateWorkerSkillInput,
  ShiftAssignment,
  CreateShiftAssignmentInput,
  UpdateShiftAssignmentInput,
  BulkCreateShiftInput,
  CapacitySummary,
  BurnoutAlert,
} from "@pillar/shared";

// ============================================================================
// WORKERS
// ============================================================================

export const workerApi = {
  getWorkers: async (filters?: { trade?: string }) => {
    const res = await api.get<{ data: Worker[] }>("/workers", {
      params: filters,
    });
    return res.data.data;
  },

  getWorker: async (id: string) => {
    const res = await api.get<{ data: Worker }>(`/workers/${id}`);
    return res.data.data;
  },

  createWorker: async (data: CreateWorkerInput) => {
    const res = await api.post<{ data: Worker }>("/workers", data);
    return res.data.data;
  },

  updateWorker: async ({
    id,
    data,
  }: {
    id: string;
    data: UpdateWorkerInput;
  }) => {
    const res = await api.patch<{ data: Worker }>(`/workers/${id}`, data);
    return res.data.data;
  },

  deleteWorker: async (id: string) => {
    await api.delete(`/workers/${id}`);
  },

  addSkill: async ({
    id,
    data,
  }: {
    id: string;
    data: CreateWorkerSkillInput;
  }) => {
    const res = await api.post<{ data: WorkerSkill }>(
      `/workers/${id}/skills`,
      data,
    );
    return res.data.data;
  },

  removeSkill: async ({ id, skillId }: { id: string; skillId: string }) => {
    await api.delete(`/workers/${id}/skills/${skillId}`);
  },
};

// ============================================================================
// SHIFTS
// ============================================================================

export const shiftApi = {
  getProjectShifts: async (
    projectId: string,
    filters?: { startDate?: string; endDate?: string },
  ) => {
    const res = await api.get<{ data: ShiftAssignment[] }>(
      `/shifts/projects/${projectId}`,
      { params: filters },
    );
    return res.data.data;
  },

  getWorkerShifts: async (
    workerId: string,
    filters?: { startDate?: string; endDate?: string },
  ) => {
    const res = await api.get<{ data: ShiftAssignment[] }>(
      `/shifts/workers/${workerId}`,
      { params: filters },
    );
    return res.data.data;
  },

  createShift: async (data: CreateShiftAssignmentInput) => {
    const res = await api.post<{ data: ShiftAssignment }>("/shifts", data);
    return res.data.data;
  },

  updateShift: async ({
    id,
    data,
  }: {
    id: string;
    data: UpdateShiftAssignmentInput;
  }) => {
    const res = await api.patch<{ data: ShiftAssignment }>(
      `/shifts/${id}`,
      data,
    );
    return res.data.data;
  },

  deleteShift: async (id: string) => {
    await api.delete(`/shifts/${id}`);
  },

  bulkCreate: async (data: BulkCreateShiftInput) => {
    const res = await api.post<{ data: unknown }>("/shifts/bulk", data);
    return res.data.data;
  },
};

// ============================================================================
// CAPACITY
// ============================================================================

export const capacityApi = {
  getSummary: async (query: {
    startDate: string;
    endDate: string;
    projectId?: string;
    trade?: string;
  }) => {
    const res = await api.get<{ data: CapacitySummary }>("/capacity/summary", {
      params: query,
    });
    return res.data.data;
  },

  getBurnoutAlerts: async (params?: { page?: number; limit?: number }) => {
    const res = await api.get<{
      data: BurnoutAlert[];
      pagination?: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
      };
    }>("/capacity/burnout-alerts", { params });
    return res.data.data;
  },

  getAvailability: async (
    date: string,
    trade?: string,
    pagination?: { page?: number; limit?: number },
  ) => {
    const res = await api.get<{
      data: unknown[];
      pagination?: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
      };
    }>("/capacity/availability", {
      params: { date, trade, ...pagination },
    });
    return res.data.data;
  },
};
