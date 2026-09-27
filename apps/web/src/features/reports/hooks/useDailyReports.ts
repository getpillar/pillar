import { useState } from "react";
import type {
  CreateDailyReportInput,
  FieldIntelligenceRollup,
  ExecutiveSummaryReport,
} from "@pillar/shared";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, projectsApi } from "@/lib/api";
import { dailyReportApi } from "@/lib/api/reports.api";
import { reportKeys, projectKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/features/auth";
import { toast } from "sonner";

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

export function sanitizeFormData<T extends Record<string, unknown>>(
  raw: T,
): Partial<T> {
  const clean: Partial<T> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value !== "" && value !== null && value !== undefined) {
      // eslint-disable-next-line security/detect-object-injection
      clean[key as keyof T] = value as T[keyof T];
    }
  }
  return clean;
}

export function useDailyReports() {
  const { projectId: routeProjectId } = useParams<{ projectId: string }>();
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [showCreate, setShowCreate] = useState(false);
  const [signingOffId, setSigningOffId] = useState<string | null>(null);
  const [execSummary, setExecSummary] = useState<ExecutiveSummaryReport | null>(
    null,
  );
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

  const { data: fieldIntelData } = useQuery({
    queryKey: ["field-intelligence", projectId],
    queryFn: () => dailyReportApi.getFieldIntelligence(projectId!),
    enabled: !!projectId,
  });

  const execSummaryMutation = useMutation({
    mutationFn: () => dailyReportApi.generateExecutiveSummary(projectId!),
    onSuccess: (res) => {
      setExecSummary(res.data.data);
    },
  });

  const createMutation = useMutation({
    mutationFn: (data: CreateDailyReportInput) =>
      api.post("/daily-reports", { ...data, projectId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: reportKeys.all });
      queryClient.invalidateQueries({
        queryKey: ["field-intelligence", projectId],
      });
      setShowCreate(false);
    },
  });

  const signOffMutation = useMutation({
    mutationFn: (reportId: string) => dailyReportApi.signOff(reportId),
    onMutate: (reportId: string) => {
      setSigningOffId(reportId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: reportKeys.all });
      queryClient.invalidateQueries({
        queryKey: ["field-intelligence", projectId],
      });
      toast.success("Daily report signed off successfully");
    },
    onError: (err: unknown) => {
      const msg =
        (
          err as {
            response?: {
              data?: { error?: { message?: string }; message?: string };
            };
          }
        )?.response?.data?.error?.message ||
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ||
        "Failed to sign off on report";
      toast.error(msg);
    },
    onSettled: () => {
      setSigningOffId(null);
    },
  });

  const { memberships, currentTenantId } = useAuthStore();
  const currentMembership = memberships.find(
    (m) => m.tenantId === currentTenantId,
  );
  const userRole = currentMembership?.role?.toLowerCase() || "";
  const canSignOff =
    !userRole || ["owner", "admin", "manager"].includes(userRole);

  const reports: DailyReportItem[] = data?.data?.data?.items || [];
  const fieldIntelligence: FieldIntelligenceRollup | null =
    fieldIntelData?.data?.data || null;

  const handleDownloadPdf = async (id: string) => {
    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL || ""}/api/v1/daily-reports/${id}/pdf`,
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
      toast.success("Daily report PDF downloaded successfully");
    } catch (error) {
      console.error("Error downloading PDF:", error);
      toast.error("Failed to download PDF report");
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
    fieldIntelligence,
    execSummary,
    setExecSummary,
    execSummaryMutation,
    createMutation,
    signOffMutation,
    signingOffId,
    canSignOff,
    handleDownloadPdf,
  };
}
