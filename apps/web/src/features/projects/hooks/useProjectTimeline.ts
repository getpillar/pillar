import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { tasksApi } from "@/lib/api/tasks.api";
import { projectKeys } from "@/lib/query-keys";

export function useProjectTimeline() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [showCriticalPath, setShowCriticalPath] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: projectKeys.timeline(projectId!),
    queryFn: () => api.get(`/timeline/projects/${projectId}`),
    enabled: !!projectId,
  });

  const { data: overdueData } = useQuery({
    queryKey: projectKeys.timelineOverdue(projectId!),
    queryFn: () => api.get(`/timeline/projects/${projectId}/overdue`),
    enabled: !!projectId,
  });

  const { data: criticalPathData } = useQuery({
    queryKey: [...projectKeys.timeline(projectId!), "critical-path"],
    queryFn: () =>
      tasksApi.getCriticalPath(projectId!).then((res: any) => res.data.data),
    enabled: !!projectId && showCriticalPath,
  });

  const updateProgressMutation = useMutation({
    mutationFn: ({
      taskId,
      progressPercent,
    }: {
      taskId: string;
      progressPercent: number;
    }) => tasksApi.updateProgress(taskId, progressPercent),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: projectKeys.timeline(projectId!),
      });
    },
  });

  const updateDatesMutation = useMutation({
    mutationFn: ({
      taskId,
      startDate,
      dueDate,
    }: {
      taskId: string;
      startDate?: string;
      dueDate?: string;
    }) => tasksApi.updateDates(taskId, startDate, dueDate),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: projectKeys.timeline(projectId!),
      });
    },
  });

  const updateDependenciesMutation = useMutation({
    mutationFn: ({
      taskId,
      dependsOn,
    }: {
      taskId: string;
      dependsOn: string[];
    }) => tasksApi.updateDependencies(taskId, dependsOn),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: projectKeys.timeline(projectId!),
      });
    },
  });

  const timelineData = data?.data?.data;
  const overdueTasks = overdueData?.data?.data || [];
  const criticalPathTasks = criticalPathData?.criticalPath || [];

  return {
    projectId,
    isLoading,
    timelineData,
    overdueTasks,
    criticalPathTasks,
    showCriticalPath,
    setShowCriticalPath,
    updateProgressMutation,
    updateDatesMutation,
    updateDependenciesMutation,
  };
}
