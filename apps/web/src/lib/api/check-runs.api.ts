import { api } from "@/lib/api/core";
import {
  CheckRunDTO,
  CheckRunItemDTO,
  CreateCheckRunPayload,
  AddCheckRunItemPayload,
} from "@pillar/shared";

export const checkRunsApi = {
  getRuns: async () => {
    const { data } = await api.get<{ data: CheckRunDTO[] }>("/check-runs");
    return data;
  },

  getRun: async (id: string) => {
    const { data } = await api.get<{ data: CheckRunDTO }>(`/check-runs/${id}`);
    return data;
  },

  createRun: async (payload: CreateCheckRunPayload) => {
    const { data } = await api.post<{ data: CheckRunDTO }>(
      "/check-runs",
      payload,
    );
    return data;
  },

  addItem: async (runId: string, payload: AddCheckRunItemPayload) => {
    const { data } = await api.post<{ data: CheckRunItemDTO }>(
      `/check-runs/${runId}/items`,
      payload,
    );
    return data;
  },

  approveRun: async (id: string) => {
    const { data } = await api.post<{ data: CheckRunDTO }>(
      `/check-runs/${id}/approve`,
    );
    return data;
  },

  processRun: async (id: string) => {
    const { data } = await api.post<{ data: CheckRunDTO }>(
      `/check-runs/${id}/process`,
    );
    return data;
  },

  removeItem: async (runId: string, itemId: string) => {
    const { data } = await api.delete<{ success: boolean }>(
      `/check-runs/${runId}/items/${itemId}`,
    );
    return data;
  },

  getPendingPayables: async () => {
    // Returns items that can be paid (e.g. from expenses, retainage, per diem)
    const { data } = await api.get<{ data: Record<string, unknown>[] }>(
      "/check-runs/pending-payables",
    );
    return data;
  },
};
