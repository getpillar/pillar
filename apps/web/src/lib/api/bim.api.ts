import { api } from "@/lib/api/core";
import {
  BimModel,
  CreateBimModelPayload,
  BimClash,
  CreateBimClashPayload,
  UpdateBimClashPayload,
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

  uploadBimModel: async (projectId: string, formData: FormData) => {
    const { data } = await api.post<{ data: BimModel } | BimModel>(
      `/bim/projects/${projectId}/bim-models/upload`,
      formData,
      {
        headers: { "Content-Type": "multipart/form-data" },
      },
    );
    return ((data as { data: BimModel }).data ?? data) as BimModel;
  },

  deleteBimModel: async (id: string) => {
    await api.delete(`/bim/bim-models/${id}`);
  },

  fetchModelBinary: async (id: string): Promise<ArrayBuffer> => {
    const { data } = await api.get<ArrayBuffer>(
      `/bim/bim-models/${id}/download`,
      {
        responseType: "arraybuffer",
      },
    );
    return data;
  },

  createClash: async (modelId: string, payload: CreateBimClashPayload) => {
    const { data } = await api.post<{ data: BimClash } | BimClash>(
      `/bim/bim-models/${modelId}/clashes`,
      payload,
    );
    return ((data as { data: BimClash }).data ?? data) as BimClash;
  },

  updateClash: async (
    modelId: string,
    clashId: string,
    payload: UpdateBimClashPayload,
  ) => {
    const { data } = await api.patch<{ data: BimClash } | BimClash>(
      `/bim/bim-models/${modelId}/clashes/${clashId}`,
      payload,
    );
    return ((data as { data: BimClash }).data ?? data) as BimClash;
  },
};
