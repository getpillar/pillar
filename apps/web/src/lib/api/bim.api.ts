import { api } from "@/lib/api/core";
import {
  BimModel,
  CreateBimModelPayload,
  BimClash,
  CreateBimClashPayload,
} from "@pillar/shared";

export const bimApi = {
  getBimModels: async (projectId: string) => {
    const { data } = await api.get<{ data: BimModel[] } | BimModel[]>(
      `/bim/projects/${projectId}/bim-models`,
    );
    return ((data as { data: BimModel[] }).data ?? data) as BimModel[];
  },

  getBimModel: async (id: string) => {
    const { data } = await api.get<
      | { data: BimModel & { clashes: BimClash[] } }
      | (BimModel & { clashes: BimClash[] })
    >(`/bim/bim-models/${id}`);
    return ((data as { data: BimModel & { clashes: BimClash[] } }).data ??
      data) as BimModel & {
      clashes: BimClash[];
    };
  },

  createBimModel: async (projectId: string, payload: CreateBimModelPayload) => {
    const { data } = await api.post<{ data: BimModel } | BimModel>(
      `/bim/projects/${projectId}/bim-models`,
      payload,
    );
    return ((data as { data: BimModel }).data ?? data) as BimModel;
  },

  createClash: async (modelId: string, payload: CreateBimClashPayload) => {
    const { data } = await api.post<{ data: BimClash } | BimClash>(
      `/bim/bim-models/${modelId}/clashes`,
      payload,
    );
    return ((data as { data: BimClash }).data ?? data) as BimClash;
  },
};
