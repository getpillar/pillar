import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, budgetApi } from "@/lib/api";
import { budgetKeys } from "@/lib/query-keys";

export function useBudgetBurndown(projectId: string) {
  const { data, isLoading } = useQuery({
    queryKey: budgetKeys.burndown(projectId),
    queryFn: () => budgetApi.getBurndown(projectId),
    enabled: !!projectId,
  });

  const burndownData = data?.data?.data || [];
  return { burndownData, isLoading };
}

export function useBudgetAnalytics() {
  const { projectId } = useParams<{ projectId: string }>();

  const { data, isLoading } = useQuery({
    queryKey: budgetKeys.analytics(projectId!),
    queryFn: () => api.get(`/budget/projects/${projectId}/analytics`),
    enabled: !!projectId,
  });

  const analytics = data?.data?.data;

  return { projectId, analytics, isLoading };
}
