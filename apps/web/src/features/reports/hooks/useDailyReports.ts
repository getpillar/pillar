import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, projectsApi } from "@/lib/api";
import { reportKeys, projectKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/features/auth";

export interface DailyReportItem {
  id: string;
  reportDate: string;
  workSummary?: string;
  weather?: string;
  temperature?: number;
  workersCount?: number;
  supervisorSignOff?: boolean;
  author?: { name: string; avatarUrl?: string };
  photos?: { id: string; url: string; thumbnailUrl?: string }[];
}

export interface ProjectOption {
  id: string;
  name: string;
}

export function sanitizeFormData(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value !== "" && value !== null && value !== undefined) {
      // eslint-disable-next-line security/detect-object-injection
      clean[key] = value;
    }
  }
  return clean;
}

export function useDailyReports() {
  const { projectId: routeProjectId } = useParams<{ projectId: string }>();
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [showCreate, setShowCreate] = useState(false);
  const queryClient = useQueryClient();

  // Resolve which projectId to use — route param takes priority
  const projectId = routeProjectId || selectedProjectId;

  // Fetch projects list for the selector (only when no route param)
  const { data: projectsData } = useQuery({
    queryKey: projectKeys.list(),
    queryFn: () => projectsApi.list({ limit: "100" }),
    enabled: !routeProjectId,
  });
  const projects: ProjectOption[] = projectsData?.data?.data?.items || [];

  const { data, isLoading } = useQuery({
    queryKey: reportKeys.daily(projectId!),
    queryFn: () => api.get(`/daily-reports/projects/${projectId}`),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      api.post("/daily-reports", { ...data, projectId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: reportKeys.all });
      setShowCreate(false);
    },
  });

  const reports = data?.data?.data?.items || [];

  const handleDownloadPdf = async (id: string) => {
    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/api/v1/reports/daily-reports/${id}/pdf`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${useAuthStore.getState().accessToken}`,
          },
        },
      );
      if (!response.ok) throw new Error("Failed to download PDF");

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Daily_Report_${id}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error) {
      console.error("Error downloading PDF:", error);
      alert("Failed to download PDF report");
    }
  };

  return {
    routeProjectId,
    selectedProjectId,
    setSelectedProjectId,
    projectId,
    showCreate,
    setShowCreate,
    projects,
    isLoading,
    reports,
    createMutation,
    handleDownloadPdf,
  };
}
