import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { subcontractorKeys } from "@/lib/query-keys";
import { toast } from "sonner";

export function useSubcontractorDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [newAccessData, setNewAccessData] = useState<{
    accessToken: string;
    portalUrl: string;
  } | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: subcontractorKeys.detail(id!),
    queryFn: () => api.get(`/subcontractors/${id}`),
    enabled: !!id,
  });

  const {
    data: genomeData,
    refetch: refetchGenome,
    isFetching: isFetchingGenome,
  } = useQuery({
    queryKey: subcontractorKeys.genome(id!),
    queryFn: () => api.get(`/subcontractors/${id}/genome`),
    enabled: !!id,
    retry: false,
  });

  const generatePortalAccessMutation = useMutation({
    mutationFn: () => api.post(`/subcontractors/${id}/portal-access`),
    onSuccess: (res) => {
      queryClient.invalidateQueries({
        queryKey: subcontractorKeys.detail(id!),
      });
      setNewAccessData(res.data.data);
      toast.success("Portal access generated successfully.");
    },
    onError: () => toast.error("Failed to generate portal access."),
  });

  const recalculateGenomeMutation = useMutation({
    mutationFn: () => api.post(`/subcontractors/${id}/genome/recalculate`),
    onSuccess: () => {
      refetchGenome();
      queryClient.invalidateQueries({
        queryKey: subcontractorKeys.detail(id!),
      });
      toast.success("Performance Genome recalculated successfully.");
    },
    onError: () => toast.error("Failed to recalculate genome."),
  });

  const revokePortalAccessMutation = useMutation({
    mutationFn: () => api.delete(`/subcontractors/${id}/portal-access`),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: subcontractorKeys.detail(id!),
      });
      setNewAccessData(null);
      toast.success("Portal access revoked successfully.");
    },
    onError: () => toast.error("Failed to revoke portal access."),
  });

  const sub = data?.data?.data;

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard!");
  };

  return {
    id,
    navigate,
    newAccessData,
    isLoading,
    isError,
    sub,
    genomeData,
    isFetchingGenome,
    generatePortalAccessMutation,
    recalculateGenomeMutation,
    revokePortalAccessMutation,
    copyToClipboard,
  };
}
