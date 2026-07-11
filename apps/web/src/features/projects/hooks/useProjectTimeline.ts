import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export function useProjectTimeline() {
  const { projectId } = useParams<{ projectId: string }>();

  const { data, isLoading } = useQuery({
    queryKey: ["timeline", projectId],
    queryFn: () => api.get(`/timeline/projects/${projectId}`),
    enabled: !!projectId,
  });

  const { data: overdueData } = useQuery({
    queryKey: ["timeline-overdue", projectId],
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
