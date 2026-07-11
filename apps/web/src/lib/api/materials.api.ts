import { api } from "@/lib/api/core";
import type {
  MaterialItem,
  MaterialTransaction,
  CreateMaterialItemInput,
  UpdateMaterialItemInput,
  CreateMaterialTransactionInput,
  InventorySummary,
} from "@pillar/shared";

export const materialsApi = {
  getProjectMaterials: async (
    projectId: string,
    filters?: { category?: string; status?: string },
  ) => {
    const res = await api.get<{ data: MaterialItem[] }>(
      `/materials/projects/${projectId}`,
      { params: filters },
    );
    return res.data.data;
  },

  getMaterial: async (id: string) => {
    const res = await api.get<{
      data: MaterialItem & { transactions?: MaterialTransaction[] };
    }>(`/materials/${id}`);
    return res.data.data;
  },

  scanQrCode: async (qrCode: string) => {
    const res = await api.get<{ data: MaterialItem }>(
      `/materials/scan/${qrCode}`,
    );
    return res.data.data;
  },

  getSummary: async (projectId: string) => {
    const res = await api.get<{ data: InventorySummary }>(
      `/materials/projects/${projectId}/summary`,
    );
    return res.data.data;
  },

  getReorderAlerts: async (projectId: string) => {
    const res = await api.get<{ data: MaterialItem[] }>(
      `/materials/projects/${projectId}/reorder-alerts`,
    );
    return res.data.data;
  },

  createMaterial: async (data: CreateMaterialItemInput) => {
    const res = await api.post<{ data: MaterialItem }>("/materials", data);
    return res.data.data;
  },

  updateMaterial: async ({
    id,
    data,
  }: {
    id: string;
    data: UpdateMaterialItemInput;
  }) => {
    const res = await api.patch<{ data: MaterialItem }>(
      `/materials/${id}`,
      data,
    );
    return res.data.data;
  },

  deleteMaterial: async (id: string) => {
    await api.delete(`/materials/${id}`);
  },

  logTransaction: async ({
    id,
    data,
  }: {
    id: string;
    data: CreateMaterialTransactionInput;
  }) => {
    const res = await api.post<{ data: MaterialTransaction }>(
      `/materials/${id}/transactions`,
      data,
    );
    return res.data.data;
  },

  getTransactions: async (id: string) => {
    const res = await api.get<{ data: MaterialTransaction[] }>(
      `/materials/${id}/transactions`,
    );
    return res.data.data;
  },
};
