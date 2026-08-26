import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { projectsApi } from "@/lib/api/projects.api";
import { ownerReportApi } from "@/lib/api/reports.api";
import { reportKeys, projectKeys } from "@/lib/query-keys";
import type {
  OwnerWeeklyReportDTO,
  CreateOwnerReportInput,
} from "@pillar/shared";

export function useOwnerReports() {
  const { projectId: routeProjectId } = useParams<{ projectId?: string }>();
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [previewReport, setPreviewReport] =
    useState<OwnerWeeklyReportDTO | null>(null);

  const queryClient = useQueryClient();

  // Active project ID resolution
  const activeProjectId = routeProjectId || selectedProjectId;

  // Projects list for switcher
  const { data: projectsData, isLoading: isProjectsLoading } = useQuery({
    queryKey: projectKeys.list(),
    queryFn: async () => {
      const res = await projectsApi.list();
      return (
        (
          res as unknown as {
            data: { projects?: Array<{ id: string; name: string }> };
          }
        )?.data?.projects ||
        (res as unknown as { projects?: Array<{ id: string; name: string }> })
          ?.projects ||
        (Array.isArray(res) ? res : [])
      );
    },
  });

  const projects = Array.isArray(projectsData) ? projectsData : [];

  // Default to first project if none selected and not in route
  const effectiveProjectId = activeProjectId || (projects[0]?.id ?? "");

  // Owner reports query with smart polling when reports are generating
  const {
    data: reports = [],
    isLoading: isReportsLoading,
    isFetching,
    error,
    refetch,
  } = useQuery<OwnerWeeklyReportDTO[]>({
    queryKey: reportKeys.ownerReports(effectiveProjectId),
    queryFn: () => ownerReportApi.list(effectiveProjectId),
    enabled: Boolean(effectiveProjectId),
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      const isGenerating = data.some(
        (r) => r.status === "GENERATING" || r.status === "DRAFT_PENDING",
      );
      return isGenerating ? 3000 : false;
    },
  });

  // Create report mutation
  const createMutation = useMutation({
    mutationFn: (input: CreateOwnerReportInput) => {
      if (!effectiveProjectId) throw new Error("Project is required");
      return ownerReportApi.create(effectiveProjectId, input);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: reportKeys.ownerReports(effectiveProjectId),
      });
      setShowCreateModal(false);
    },
  });

  return {
    routeProjectId,
    selectedProjectId: effectiveProjectId,
    setSelectedProjectId,
    projectId: effectiveProjectId,
    projects,
    isProjectsLoading,
    reports,
    isLoading: isReportsLoading,
    isFetching,
    error,
    refetch,
    showCreateModal,
    setShowCreateModal,
    previewReport,
    setPreviewReport,
    createMutation,
  };
}
