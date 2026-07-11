import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { retainageApi } from "@/lib/api";

export function useRetainage() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();

  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

  const { data: summary, isLoading: loadingSummary } = useQuery({
    queryKey: ["retainage-summary", projectId],
    queryFn: () => retainageApi.getProjectSummary(projectId!),
    enabled: !!projectId,
  });

  const { data: records, isLoading: loadingRecords } = useQuery({
    queryKey: ["retainage-records", projectId],
    queryFn: () => retainageApi.getProjectRecords(projectId!),
    enabled: !!projectId,
  });

  const approveReleaseMutation = useMutation({
    mutationFn: (releaseId: string) => retainageApi.approveRelease(releaseId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["retainage-records"] });
      queryClient.invalidateQueries({ queryKey: ["retainage-summary"] });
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
