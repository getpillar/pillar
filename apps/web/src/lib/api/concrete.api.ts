import { api } from "@/lib/api/index";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export interface ConcretePour {
  id: string;
  tenantId: string;
  projectId: string;
  ticketNumber: string;
  supplier: string;
  mixDesign: string;
  volume: string | number; // Decimal string from backend
  unit: string;
  dispatchTime?: string | null;
  arrivalTime?: string | null;
  pourStartTime?: string | null;
  finishTime?: string | null;
  slump?: string | number | null;
  airContent?: string | number | null;
  temperature?: string | number | null;
  location?: string | null;
  notes?: string | null;
  budgetItemId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateConcretePourPayload {
  ticketNumber: string;
  supplier: string;
  mixDesign: string;
  volume: number;
  unit?: string;
  dispatchTime?: string | null;
  arrivalTime?: string | null;
  pourStartTime?: string | null;
  finishTime?: string | null;
  slump?: number | null;
  airContent?: number | null;
  temperature?: number | null;
  location?: string | null;
  notes?: string | null;
  budgetItemId?: string | null;
}

export interface UpdateConcretePourPayload extends Partial<CreateConcretePourPayload> {}

export const concreteApi = {
  getPours: async (projectId: string) => {
    const res = await api.get<{ data: ConcretePour[] }>(
      `/projects/${projectId}/concrete-pours`,
    );
    return res.data.data;
  },
  getPourById: async (pourId: string) => {
    const res = await api.get<{ data: ConcretePour }>(
      `/concrete-pours/${pourId}`,
    );
    return res.data.data;
  },
  createPour: async (projectId: string, data: CreateConcretePourPayload) => {
    const res = await api.post<{ data: ConcretePour }>(
      `/projects/${projectId}/concrete-pours`,
      data,
    );
    return res.data.data;
  },
  updatePour: async (pourId: string, data: UpdateConcretePourPayload) => {
    const res = await api.patch<{ data: ConcretePour }>(
      `/concrete-pours/${pourId}`,
      data,
    );
    return res.data.data;
  },
  deletePour: async (pourId: string) => {
    const res = await api.delete(`/concrete-pours/${pourId}`);
    return res.data;
  },
};

// Hooks
export const useConcretePours = (projectId: string) => {
  return useQuery({
    queryKey: ["projects", projectId, "concrete-pours"],
    queryFn: () => concreteApi.getPours(projectId),
    enabled: !!projectId,
  });
};

export const useConcretePour = (pourId: string) => {
  return useQuery({
    queryKey: ["concrete-pours", pourId],
    queryFn: () => concreteApi.getPourById(pourId),
    enabled: !!pourId,
  });
};

export const useCreateConcretePour = (projectId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateConcretePourPayload) =>
      concreteApi.createPour(projectId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["projects", projectId, "concrete-pours"],
      });
    },
  });
};

export const useUpdateConcretePour = (projectId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      pourId,
      data,
    }: {
      pourId: string;
      data: UpdateConcretePourPayload;
    }) => concreteApi.updatePour(pourId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["projects", projectId, "concrete-pours"],
      });
    },
  });
};

export const useDeleteConcretePour = (projectId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pourId: string) => concreteApi.deletePour(pourId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["projects", projectId, "concrete-pours"],
      });
    },
  });
};
