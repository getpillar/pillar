import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { pillarAIApi } from "@/lib/api/pillar-ai.api";
import type { ProjectAIHealthAssessment } from "@pillar/shared";

export function useProjectAIHealth(projectId?: string | null) {
  const queryClient = useQueryClient();
  const queryKey = ["pillar-ai", "project-health", projectId || ""];

  const query = useQuery<ProjectAIHealthAssessment>({
    queryKey,
    queryFn: () => {
      if (!projectId) {
        throw new Error("Project ID is required to fetch AI health assessment");
      }
      return pillarAIApi.getProjectAIHealth(projectId);
    },
    enabled: Boolean(projectId),
    staleTime: 60_000, // 1 minute fresh
    gcTime: 5 * 60_000,
  });

  const mutation = useMutation<ProjectAIHealthAssessment, Error>({
    mutationFn: () => {
      if (!projectId) {
        throw new Error(
          "Project ID is required to evaluate AI health assessment",
        );
      }
      return pillarAIApi.evaluateProjectAIHealth(projectId);
    },
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data);
    },
  });

  return {
    assessment: query.data,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    reevaluate: () => mutation.mutate(),
    isEvaluating: mutation.isPending,
  };
}
