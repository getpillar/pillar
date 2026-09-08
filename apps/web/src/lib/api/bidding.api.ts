import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/core";

export interface BidPackage {
  id: string;
  projectId: string;
  title: string;
  scopeOfWork?: string;
  dueDate?: string;
  status: "DRAFT" | "OPEN" | "CLOSED" | "AWARDED";
  _count?: { bids: number };
}

export interface BidLevelingMatrix {
  bidPackage: {
    id: string;
    title: string;
  };
  bids: Array<{
    id: string;
    subcontractorId: string;
    subcontractorName: string;
    totalAmount: number;
    adjustedTotal: number;
    items: Array<{
      id: string;
      bidPackageItemId: string;
      amount: number;
      isIncluded: boolean;
      notes?: string;
    }>;
    adjustments: Array<{
      id: string;
      bidPackageItemId?: string;
      amount: number;
      reason: string;
    }>;
  }>;
  packageItems: Array<{
    id: string;
    description: string;
    estimatedQuantity?: number;
    unit?: string;
  }>;
}

export const useBidPackages = (projectId: string) => {
  return useQuery({
    queryKey: ["bid-packages", projectId],
    queryFn: async () => {
      const { data } = await api.get<{ data: BidPackage[] }>(
        `/bidding/projects/${projectId}/bid-packages`,
      );
      return data.data;
    },
    enabled: !!projectId,
  });
};

export const useBidLevelingMatrix = (
  projectId: string,
  bidPackageId: string,
) => {
  return useQuery({
    queryKey: ["bid-leveling-matrix", projectId, bidPackageId],
    queryFn: async () => {
      const { data } = await api.get<{ data: BidLevelingMatrix }>(
        `/bidding/projects/${projectId}/bid-packages/${bidPackageId}/leveling-matrix`,
      );
      return data.data;
    },
    enabled: !!projectId && !!bidPackageId,
  });
};

export const useAddLevelingAdjustment = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: {
      bidId: string;
      bidPackageItemId?: string;
      amount: number;
      reason: string;
    }) => {
      const { bidId, ...body } = params;
      const { data } = await api.post(
        `/bidding/bids/${bidId}/adjustments`,
        body,
      );
      return data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bid-leveling-matrix"] });
    },
  });
};

export interface CreateBidPackageItemInput {
  description: string;
  estimatedQuantity?: number;
  unit?: string;
}

export interface CreateBidPackageInput {
  projectId: string;
  title: string;
  scopeOfWork?: string;
  dueDate?: string;
  items: CreateBidPackageItemInput[];
}

export const useCreateBidPackage = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      projectId,
      ...payload
    }: CreateBidPackageInput): Promise<BidPackage> => {
      const { data } = await api.post<{ data: BidPackage }>(
        `/bidding/projects/${projectId}/bid-packages`,
        payload,
      );
      return data.data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["bid-packages", variables.projectId],
      });
    },
  });
};
