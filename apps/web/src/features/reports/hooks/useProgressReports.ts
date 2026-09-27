import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { reportKeys } from "@/lib/query-keys";
import { progressReportApi } from "@/lib/api";
import { useAuthStore } from "@/features/auth";
import { toast } from "sonner";

export type Period = "weekly" | "monthly";

export function getWeekStart(offset: number) {
  const d = new Date();
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff + offset * 7);
  return d.toISOString().split("T")[0];
}

export function getMonthStr(offset: number) {
  const d = new Date();
  d.setMonth(d.getMonth() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function useProgressReports() {
  const { projectId } = useParams<{ projectId: string }>();
  const [period, setPeriod] = useState<Period>("weekly");
  const [offset, setOffset] = useState(0);

  const weekStart = getWeekStart(offset);
  const monthStr = getMonthStr(offset);

  const { data, isLoading } = useQuery({
    queryKey: reportKeys.progress(projectId!, period, offset),
    queryFn: () =>
      period === "weekly"
        ? progressReportApi.weekly(projectId!, { weekStart })
        : progressReportApi.monthly(projectId!, { month: monthStr }),
    enabled: !!projectId,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const report = data?.data?.data as any;

  const handleDownloadPdf = async () => {
    try {
      const urlParam =
        period === "weekly"
          ? `weekly/pdf?weekStart=${weekStart}`
          : `monthly/pdf?month=${monthStr}`;
      const response = await fetch(
        `${import.meta.env.VITE_API_URL || ""}/api/v1/reports/projects/${projectId}/${urlParam}`,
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
      const dateStr = period === "weekly" ? weekStart : monthStr;
      a.download = `Progress_Report_${period}_${dateStr}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast.success("Progress report PDF downloaded successfully");
    } catch (error) {
      console.error("Error downloading PDF:", error);
      toast.error("Failed to download PDF report");
    }
  };

  return {
    projectId,
    period,
    setPeriod,
    offset,
    setOffset,
    weekStart,
    monthStr,
    isLoading,
    report,
    handleDownloadPdf,
  };
}
