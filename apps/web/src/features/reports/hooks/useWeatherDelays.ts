import { useState } from "react";
import type { CreateWeatherDelayInput } from "@pillar/shared";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { weatherDelayApi } from "@/lib/api";
import { reportKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/features/auth";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/utils";

export interface CreateForm {
  delayDate: string;
  weatherType: string;
  hoursLost: string;
  fullDayLost: boolean;
  description: string;
  impactedTrades: string;
  reportedToOwner: boolean;
}

export const defaultForm: CreateForm = {
  delayDate: "",
  weatherType: "rain",
  hoursLost: "8",
  fullDayLost: false,
  description: "",
  impactedTrades: "",
  reportedToOwner: false,
};

export interface SummaryData {
  totalDelays: number;
  totalHoursLost: number;
  totalFullDaysLost: number;
  byType: Record<string, { count: number; hoursLost: number }>;
}

export interface WeatherDelayItem {
  id: string;
  delayDate: string;
  weatherType: string;
  hoursLost: number | string;
  fullDayLost: boolean;
  description?: string;
  impactedTrades?: string;
  reportedToOwner: boolean;
  documenter?: { name: string };
  dailyReport?: { id: string; reportDate: string };
  createdAt: string;
}

export function useWeatherDelays() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [typeFilter, setTypeFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<CreateForm>(defaultForm);

  const { data, isLoading } = useQuery({
    queryKey: reportKeys.weatherDelays(projectId!, typeFilter),
    queryFn: () =>
      weatherDelayApi.listByProject(projectId!, {
        ...(typeFilter && { weatherType: typeFilter }),
      }),
    enabled: !!projectId,
  });

  const { data: summaryData } = useQuery({
    queryKey: reportKeys.weatherDelaysSummary(projectId!),
    queryFn: () => weatherDelayApi.summary(projectId!),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: CreateWeatherDelayInput) => weatherDelayApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: reportKeys.weatherDelays(projectId!),
      });
      queryClient.invalidateQueries({
        queryKey: reportKeys.weatherDelaysSummary(projectId!),
      });
      setShowCreate(false);
      setForm(defaultForm);
      toast.success("Weather delay logged successfully");
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err, "Failed to log weather delay"));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => weatherDelayApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: reportKeys.weatherDelays(projectId!),
      });
      queryClient.invalidateQueries({
        queryKey: reportKeys.weatherDelaysSummary(projectId!),
      });
      toast.success("Weather delay deleted successfully");
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err, "Failed to delete weather delay"));
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const delays = (data?.data?.data as any[]) ?? [];
  const summary = (summaryData?.data?.data as SummaryData) ?? null;

  const handleCreate = () => {
    createMutation.mutate({
      projectId: projectId!,
      delayDate: form.delayDate,
      weatherType: form.weatherType,
      hoursLost: parseFloat(form.hoursLost),
      fullDayLost: form.fullDayLost,
      description: form.description || undefined,
      impactedTrades: form.impactedTrades || undefined,
      reportedToOwner: form.reportedToOwner,
    });
  };

  const handleDownloadPdf = async () => {
    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL || ""}/api/v1/weather-delays/projects/${projectId}/summary/pdf`,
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
      a.download = `Weather_Delay_Summary_${projectId}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast.success("Weather delay summary downloaded successfully");
    } catch (error) {
      console.error("Error downloading PDF:", error);
      toast.error("Failed to download PDF report");
    }
  };

  return {
    projectId,
    typeFilter,
    setTypeFilter,
    showCreate,
    setShowCreate,
    form,
    setForm,
    isLoading,
    delays,
    summary,
    createMutation,
    deleteMutation,
    handleCreate,
    handleDownloadPdf,
  };
}
