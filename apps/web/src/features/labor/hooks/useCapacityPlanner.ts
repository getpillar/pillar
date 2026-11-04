import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, addDays } from "date-fns";
import { capacityApi, shiftApi } from "@/lib/api";
import { laborKeys } from "@/lib/query-keys";
import { useProjectsList } from "@/features/projects/hooks/useProjects";

export function useCapacityPlanner() {
  const [startDate, setStartDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [endDate, setEndDate] = useState(
    format(addDays(new Date(), 7), "yyyy-MM-dd"),
  );
  const [projectId, setProjectId] = useState<string>("");

  const { projects, isLoading: isLoadingProjects } = useProjectsList();

  // Auto-select first project if none is selected
  useEffect(() => {
    if (!projectId && projects && projects.length > 0) {
      setProjectId(projects[0].id);
    }
  }, [projectId, projects]);

  const { data: summary, isLoading: isLoadingSummary } = useQuery({
    queryKey: laborKeys.capacitySummary(startDate, endDate, projectId),
    queryFn: () => capacityApi.getSummary({ startDate, endDate, projectId }),
  });

  const { data: alerts, isLoading: isLoadingAlerts } = useQuery({
    queryKey: laborKeys.burnoutAlerts(),
    queryFn: () => capacityApi.getBurnoutAlerts(),
  });

  const { data: shifts, isLoading: isLoadingShifts } = useQuery({
    queryKey: laborKeys.allShifts(startDate, endDate, projectId),
    queryFn: () => shiftApi.getProjectShifts(projectId, { startDate, endDate }),
    enabled: !!projectId,
  });

  return {
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    projectId,
    setProjectId,
    projects,
    isLoadingProjects,
    summary,
    isLoadingSummary,
    alerts,
    isLoadingAlerts,
    shifts,
    isLoadingShifts,
  };
}
