import { api } from "@/lib/api/core";
import {
  BimModel,
  CreateBimModelPayload,
  BimClash,
  CreateBimClashPayload,
} from "@pillar/shared";

export const bimApi = {
  getBimModels: async (projectId: string) => {
    const { data } = await api.get<BimModel[]>(
      `/projects/${projectId}/bim-models`,
    );
    return data;
  },

  getBimModel: async (id: string) => {
    const { data } = await api.get<BimModel & { clashes: BimClash[] }>(
      `/bim-models/${id}`,
    );
    return data;
  },

  createBimModel: async (projectId: string, payload: CreateBimModelPayload) => {
    const { data } = await api.post<BimModel>(
      `/projects/${projectId}/bim-models`,
      payload,
    );
    return data;
  },

  createClash: async (modelId: string, payload: CreateBimClashPayload) => {
    const { data } = await api.post<BimClash>(
      `/bim-models/${modelId}/clashes`,
      payload,
    );
    return data;
  },
};
