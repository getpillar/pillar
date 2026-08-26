import { useQuery } from "@tanstack/react-query";
import { analyticsApi } from "@/lib/api/analytics.api";
import { analyticsKeys } from "@/lib/query-keys";
import type { ProjectEVMResponse, PortfolioEVMResponse } from "@pillar/shared";

export function usePortfolioEVM() {
  return useQuery<PortfolioEVMResponse>({
    queryKey: analyticsKeys.evmPortfolio(),
    queryFn: () => analyticsApi.getPortfolioEVM(),
    staleTime: 60 * 1000,
  });
}

export function useProjectEVM(projectId?: string | null) {
  return useQuery<ProjectEVMResponse>({
    queryKey: analyticsKeys.evmProject(projectId || ""),
    queryFn: () => analyticsApi.getProjectEVM(projectId!),
    enabled: Boolean(projectId),
    staleTime: 60 * 1000,
  });
}
