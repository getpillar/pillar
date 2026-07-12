import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";

export function useProjectTimeline() {
  const { projectId } = useParams<{ projectId: string }>();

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

  const timelineData = data?.data?.data;
  const overdueTasks = overdueData?.data?.data || [];

  return {
    projectId,
    isLoading,
    timelineData,
    overdueTasks,
  };
}
