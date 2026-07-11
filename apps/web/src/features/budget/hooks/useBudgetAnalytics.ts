import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, budgetApi } from "@/lib/api";

export function useBudgetBurndown(projectId: string) {
  const { data, isLoading } = useQuery({
    queryKey: ["budget-burndown", projectId],
    queryFn: () => budgetApi.getBurndown(projectId),
    enabled: !!projectId,
  });

  const burndownData = data?.data?.data || [];
  return { burndownData, isLoading };
}

export function useBudgetAnalytics() {
  const { projectId } = useParams<{ projectId: string }>();

  const { data, isLoading } = useQuery({
    queryKey: ["budget-analytics", projectId],
    queryFn: () => api.get(`/budget/projects/${projectId}/analytics`),
    enabled: !!projectId,
  });

  const analytics = data?.data?.data;

  return { projectId, analytics, isLoading };
}
