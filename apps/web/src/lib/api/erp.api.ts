import { api } from "@/lib/api/core";
import type {
  ErpConnection,
  ErpProvider,
  ErpProviderMetadata,
} from "@pillar/shared";

export const erpApi = {
  getProviders: async () => {
    const res = await api.get<{ data: ErpProviderMetadata[] }>(
      "/erp/connections/providers",
    );
    return res.data.data;
  },

  getConnections: async () => {
    const res = await api.get<{ data: ErpConnection[] }>("/erp/connections");
    return res.data.data;
  },

  getConnection: async (id: string) => {
    const res = await api.get<{ data: ErpConnection }>(
      `/erp/connections/${id}`,
    );
    return res.data.data;
  },

  createConnection: async (data: {
    provider: ErpProvider;
    displayName: string;
  }) => {
    const res = await api.post<{ data: ErpConnection }>(
      "/erp/connections",
      data,
    );
    return res.data.data;
  },

  deleteConnection: async (id: string) => {
    await api.delete(`/erp/connections/${id}`);
  },

  syncConnection: async (id: string) => {
    const res = await api.post<{ success: boolean; message: string }>(
      `/erp/connections/${id}/sync`,
    );
    return res.data;
  },

  getSyncLogs: async (id: string, params?: Record<string, string>) => {
    const res = await api.get(`/erp/connections/${id}/logs`, { params });
    return res.data.data;
  },

  retrySyncLog: async (logId: string) => {
    const res = await api.post(`/erp/connections/sync-logs/${logId}/retry`);
    return res.data.data;
  },
};
