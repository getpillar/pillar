import { api } from "@/lib/api/core";
import {
  PerDiemRecordDTO,
  CalculatePerDiemPayload,
  CreatePerDiemRecordPayload,
  GsaPerDiemRate,
} from "@pillar/shared";

export const perDiemApi = {
  getRates: async (zipCode: string) => {
    const { data } = await api.get<{ data: GsaPerDiemRate }>(
      `/per-diem/rates/${zipCode}`,
    );
    return data;
  },

  calculate: async (payload: CalculatePerDiemPayload) => {
    const { data } = await api.post<{ data: Record<string, unknown> }>(
      "/per-diem/calculate",
      payload,
    );
    return data;
  },

  getRecords: async (projectId: string) => {
    const { data } = await api.get<{ data: PerDiemRecordDTO[] }>(
      `/per-diem/projects/${projectId}`,
    );
    return data;
  },

  createRecord: async (payload: CreatePerDiemRecordPayload) => {
    const { data } = await api.post<{ data: PerDiemRecordDTO }>(
      "/per-diem",
      payload,
    );
    return data;
  },

  submitRecord: async (id: string) => {
    const { data } = await api.post<{ data: PerDiemRecordDTO }>(
      `/per-diem/${id}/submit`,
    );
    return data;
  },

  approveRecord: async (id: string) => {
    const { data } = await api.post<{ data: PerDiemRecordDTO }>(
      `/per-diem/${id}/approve`,
    );
    return data;
  },

  deleteRecord: async (id: string) => {
    const { data } = await api.delete<{ success: boolean }>(`/per-diem/${id}`);
    return data;
  },
};
