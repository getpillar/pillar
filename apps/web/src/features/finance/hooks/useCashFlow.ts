import { useState, useMemo } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CashFlowApi } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";

import { useProjectsList } from "@/features/projects/hooks/useProjects";
import type { CashFlowForecast } from "@pillar/shared";
import { toast } from "sonner";

export function useCashFlow() {
  const { projectId: routeProjectId } = useParams<{ projectId?: string }>();
  const queryClient = useQueryClient();

  // Project selection: from route param or local selection
  const { projects, isLoading: isLoadingProjects } = useProjectsList();
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [timeHorizon, setTimeHorizon] = useState<30 | 60 | 90>(90);

  const activeProjectId = useMemo(() => {
    if (routeProjectId) return routeProjectId;
    if (selectedProjectId) return selectedProjectId;
    if (projects && projects.length > 0) return projects[0].id;
    return "";
  }, [routeProjectId, selectedProjectId, projects]);

  const activeProject = useMemo(() => {
    return projects.find(
      (p: { id: string; name: string }) => p.id === activeProjectId,
    );
  }, [projects, activeProjectId]);

  // Query the latest forecast for the active project
  const {
    data: forecastResponse,
    isLoading: isLoadingForecast,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: projectKeys.cashflowForecast(activeProjectId),
    queryFn: () => CashFlowApi.getLatestForecast(activeProjectId),
    enabled: !!activeProjectId,
  });

  const forecast = forecastResponse?.data?.data as CashFlowForecast | undefined;

  // Generate / Regenerate forecast mutation
  const generateMutation = useMutation({
    mutationFn: (targetProjectId: string) =>
      CashFlowApi.generateForecast(targetProjectId),
    onMutate: () => setIsGenerating(true),
    onSuccess: () => {
      toast.success("Cash flow projection generation started", {
        description: "The forecast will update in a few moments.",
      });
      setTimeout(() => {
        queryClient.invalidateQueries({
          queryKey: projectKeys.cashflowForecast(activeProjectId),
        });
        setIsGenerating(false);
      }, 3000);
    },
    onError: (err: unknown) => {
      const errorMsg =
        err instanceof Error ? err.message : "Failed to generate projection";
      toast.error(errorMsg);
      setIsGenerating(false);
    },
  });

  // Filter daily projections according to selected time horizon (30, 60, 90 days)
  const filteredProjections = useMemo(() => {
    if (!forecast?.dailyProjections) return [];
    return forecast.dailyProjections.slice(0, timeHorizon);
  }, [forecast?.dailyProjections, timeHorizon]);

  // Derived Summary Metrics
  const summaryMetrics = useMemo(() => {
    if (!filteredProjections.length) {
      return {
        currentPosition: 0,
        minPosition: 0,
        totalInflows: 0,
        totalOutflows: 0,
        netCashFlow: 0,
      };
    }

    const currentPosition = filteredProjections[0]?.projectedCashPosition ?? 0;
    const minPosition = Math.min(
      ...filteredProjections.map((p) => p.projectedCashPosition),
    );
    const totalInflows = filteredProjections.reduce(
      (acc, curr) => acc + (curr.inflows || 0),
      0,
    );
    const totalOutflows = filteredProjections.reduce(
      (acc, curr) => acc + (curr.outflows || 0),
      0,
    );
    const netCashFlow = totalInflows - totalOutflows;

    return {
      currentPosition,
      minPosition,
      totalInflows,
      totalOutflows,
      netCashFlow,
    };
  }, [filteredProjections]);

  return {
    routeProjectId,
    activeProjectId,
    activeProject,
    selectedProjectId,
    setSelectedProjectId,
    projects,
    isLoadingProjects,
    forecast,
    filteredProjections,
    summaryMetrics,
    timeHorizon,
    setTimeHorizon,
    isLoadingForecast,
    isGenerating: isGenerating || generateMutation.isPending,
    isError,
    error,
    refetch,
    generateForecast: () => {
      if (activeProjectId) {
        generateMutation.mutate(activeProjectId);
      }
    },
  };
}
