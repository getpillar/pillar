import { api } from "@/lib/api/core";

export interface PhotoCategoryStat {
  category: string;
  count: number;
}

export interface PhotoStatsData {
  total: number;
  byCategory: PhotoCategoryStat[];
}

export interface PhotoListParams {
  category?: string;
  startDate?: string;
  endDate?: string;
  page?: string;
  limit?: string;
}

export const photoApi = {
  getStats: async (projectId: string): Promise<PhotoStatsData> => {
    const { data } = await api.get<{
      success: boolean;
      data: PhotoStatsData;
    }>(`/photos/projects/${projectId}/stats`);
    return data.data;
  },

  listByProject: async (projectId: string, params?: PhotoListParams) => {
    const { data } = await api.get(`/photos/projects/${projectId}`, {
      params,
    });
    return data.data;
  },

  getByDate: async (projectId: string) => {
    const { data } = await api.get(`/photos/projects/${projectId}/by-date`);
    return data.data;
  },

  getById: async (id: string) => {
    const { data } = await api.get(`/photos/${id}`);
    return data.data;
  },

  update: async (id: string, payload: Record<string, unknown>) => {
    const { data } = await api.patch(`/photos/${id}`, payload);
    return data.data;
  },

  delete: async (id: string) => {
    await api.delete(`/photos/${id}`);
  },
};
