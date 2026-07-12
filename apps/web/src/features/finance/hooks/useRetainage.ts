import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { retainageApi } from "@/lib/api";
import { financeKeys } from "@/lib/query-keys";

export function useRetainage() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();

  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

  const { data: summary, isLoading: loadingSummary } = useQuery({
    queryKey: financeKeys.retainageSummary(projectId!),
    queryFn: () => retainageApi.getProjectSummary(projectId!),
    enabled: !!projectId,
  });

  const { data: records, isLoading: loadingRecords } = useQuery({
    queryKey: financeKeys.retainageRecords(projectId!),
    queryFn: () => retainageApi.getProjectRecords(projectId!),
    enabled: !!projectId,
  });

  const approveReleaseMutation = useMutation({
    mutationFn: (releaseId: string) => retainageApi.approveRelease(releaseId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: financeKeys.retainageRecords(projectId!),
      });
      queryClient.invalidateQueries({
        queryKey: financeKeys.retainageSummary(projectId!),
      });
    },
  });

  return {
    projectId,
    selectedRecordId,
    setSelectedRecordId,
    summary,
    loadingSummary,
    records,
    loadingRecords,
    approveReleaseMutation,
  };
}
