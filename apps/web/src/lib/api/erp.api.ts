import { api } from "@/lib/api/core";
import type { ErpConnection, ErpProvider } from "@pillar/shared";

export const erpApi = {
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
};
