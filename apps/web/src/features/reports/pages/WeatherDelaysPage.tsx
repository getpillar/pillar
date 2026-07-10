import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import { useState } from "react";
import {
  CloudRain,
  Plus,
  X,
  Calendar,
  Clock,
  ArrowLeft,
  User,
  Snowflake,
  Sun,
  Wind,
  CloudLightning,
  Droplets,
  Thermometer,
  Trash2,
  AlertTriangle,
  CheckCircle,
  FileText,
} from "lucide-react";
import { weatherDelayApi } from "@/lib/api";
import { useAuthStore } from "@/features/auth/stores/auth.store";
import { PageHeader, EmptyState, StatusBadge } from "@/components/ui";
import { WEATHER_DELAY_TYPE_VARIANT } from "@/lib/constants";

const WEATHER_TYPES = [
  { value: "rain", label: "Rain" },
  { value: "snow", label: "Snow" },
  { value: "ice", label: "Ice" },
  { value: "extreme_heat", label: "Extreme Heat" },
  { value: "extreme_cold", label: "Extreme Cold" },
  { value: "wind", label: "High Wind" },
  { value: "flooding", label: "Flooding" },
  { value: "lightning", label: "Lightning" },
  { value: "hurricane", label: "Hurricane/Storm" },
  { value: "other", label: "Other" },
];

const WEATHER_ICONS: Record<string, React.ReactNode> = {
  rain: <CloudRain className="h-4 w-4" />,
  snow: <Snowflake className="h-4 w-4" />,
  ice: <Droplets className="h-4 w-4" />,
  extreme_heat: <Sun className="h-4 w-4" />,
  extreme_cold: <Thermometer className="h-4 w-4" />,
  wind: <Wind className="h-4 w-4" />,
  flooding: <Droplets className="h-4 w-4" />,
  lightning: <CloudLightning className="h-4 w-4" />,
  hurricane: <AlertTriangle className="h-4 w-4" />,
  other: <CloudRain className="h-4 w-4" />,
};

const FILTER_TABS = [{ value: "", label: "All" }, ...WEATHER_TYPES];

interface CreateForm {
  delayDate: string;
  weatherType: string;
  hoursLost: string;
  fullDayLost: boolean;
  description: string;
  impactedTrades: string;
  reportedToOwner: boolean;
}

const defaultForm: CreateForm = {
  delayDate: "",
  weatherType: "rain",
  hoursLost: "8",
  fullDayLost: false,
  description: "",
  impactedTrades: "",
  reportedToOwner: false,
};

interface SummaryData {
  totalDelays: number;
  totalHoursLost: number;
  totalFullDaysLost: number;
  byType: Record<string, { count: number; hoursLost: number }>;
}

interface WeatherDelayItem {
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

export function WeatherDelaysPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [typeFilter, setTypeFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<CreateForm>(defaultForm);

  const { data, isLoading } = useQuery({
    queryKey: ["weather-delays", projectId, typeFilter],
    queryFn: () =>
      weatherDelayApi.listByProject(projectId!, {
        ...(typeFilter && { weatherType: typeFilter }),
      }),
    enabled: !!projectId,
  });

  const { data: summaryData } = useQuery({
    queryKey: ["weather-delays-summary", projectId],
    queryFn: () => weatherDelayApi.summary(projectId!),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => weatherDelayApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["weather-delays", projectId],
      });
      queryClient.invalidateQueries({
        queryKey: ["weather-delays-summary", projectId],
      });
      setShowCreate(false);
      setForm(defaultForm);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => weatherDelayApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["weather-delays", projectId],
      });
      queryClient.invalidateQueries({
        queryKey: ["weather-delays-summary", projectId],
      });
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const delays = (data?.data?.data as any[]) ?? [];
  const summary = (summaryData?.data?.data as SummaryData) ?? null;

  const handleCreate = () => {
    createMutation.mutate({
      projectId,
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
        `${import.meta.env.VITE_API_URL}/api/v1/reports/weather-delays/projects/${projectId}/summary/pdf`,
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
    } catch (error) {
      console.error("Error downloading PDF:", error);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border border-[#A68B5B] border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <Link
          to={`/projects/${projectId}`}
          className="inline-flex items-center gap-2 text-sm text-[#718096] hover:text-[#A68B5B] transition-colors mb-4"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Project
        </Link>
      </div>

      <PageHeader
        label="Schedule Justification"
        title="Weather Delay Log"
        description="Track lost work days due to weather conditions to formally justify schedule extensions to owners and stakeholders."
        actions={
          <div className="flex items-center gap-3">
            <button
              onClick={handleDownloadPdf}
              className="flex items-center gap-2 px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
            >
              <FileText className="h-4 w-4" />
              Export PDF
            </button>
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 px-5 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#8A7048] transition-all duration-500"
            >
              <Plus className="h-4 w-4" />
              Log Delay
            </button>
          </div>
        }
      />

      {/* Summary Stats */}
      {summary && summary.totalDelays > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-5">
            <p className="text-xs tracking-[0.1em] text-[#4A5568] uppercase mb-3">
              Total Delays
            </p>
            <div className="flex items-baseline gap-2">
              <h3 className="text-2xl font-medium text-white tracking-tight">
                {summary.totalDelays}
              </h3>
              <span className="text-sm text-[#4A5568]">events</span>
            </div>
          </div>
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-5">
            <p className="text-xs tracking-[0.1em] text-[#A68B5B] uppercase mb-3">
              Total Hours Lost
            </p>
            <div className="flex items-baseline gap-2">
              <h3 className="text-2xl font-medium text-white tracking-tight">
                {summary.totalHoursLost.toFixed(1)}
              </h3>
              <span className="text-sm text-[#4A5568]">hrs</span>
            </div>
          </div>
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-5">
            <p className="text-xs tracking-[0.1em] text-[#9E534F] uppercase mb-3">
              Full Days Lost
            </p>
            <div className="flex items-baseline gap-2">
              <h3 className="text-2xl font-medium text-white tracking-tight">
                {summary.totalFullDaysLost}
              </h3>
              <span className="text-sm text-[#4A5568]">days</span>
            </div>
          </div>
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-5">
            <p className="text-xs tracking-[0.1em] text-[#4A9079] uppercase mb-3">
              Est. Schedule Impact
            </p>
            <div className="flex items-baseline gap-2">
              <h3 className="text-2xl font-medium text-white tracking-tight">
                +{Math.ceil(summary.totalHoursLost / 8)}
              </h3>
              <span className="text-sm text-[#4A5568]">work days</span>
            </div>
          </div>
        </div>
      )}

      {/* Weather Type Breakdown */}
      {summary && summary.totalDelays > 0 && (
        <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-5 mb-6">
          <p className="text-xs tracking-[0.1em] text-[#4A5568] uppercase mb-4">
            Breakdown by Weather Type
          </p>
          <div className="flex flex-wrap gap-3">
            {Object.entries(summary.byType).map(([type, data]) => (
              <div
                key={type}
                className="flex items-center gap-2 px-3 py-2 bg-[#111111] border border-[#1A1A1A]"
              >
                <span className="text-[#718096]">
                  {/* eslint-disable-next-line security/detect-object-injection */}
                  {WEATHER_ICONS[type] || WEATHER_ICONS.other}
                </span>
                <span className="text-xs text-white font-medium capitalize">
                  {WEATHER_TYPES.find((t) => t.value === type)?.label || type}
                </span>
                <span className="text-[10px] text-[#4A5568] font-mono">
                  {data.count}× · {data.hoursLost.toFixed(1)}h
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex gap-1 mb-6 border-b border-[#1A1A1A] overflow-x-auto">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.value}
            onClick={() => setTypeFilter(tab.value)}
            className={`px-4 py-2.5 text-xs font-medium tracking-wide transition-all duration-300 border-b-2 whitespace-nowrap ${
              typeFilter === tab.value
                ? "text-[#A68B5B] border-[#A68B5B]"
                : "text-[#718096] border-transparent hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Delays List */}
      {delays.length === 0 ? (
        <EmptyState
          icon={
            <CloudRain className="h-6 w-6 text-[#4A5568]" strokeWidth={1.5} />
          }
          title="No weather delays logged"
          description="Log weather-related work stoppages to build a formal record for schedule extension claims."
          action={
            <button
              onClick={() => setShowCreate(true)}
              className="px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
            >
              Log First Delay
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {delays.map((delay: WeatherDelayItem) => (
            <div
              key={delay.id}
              className="bg-[#0A0A0A] border border-[#1A1A1A] p-5 hover:border-[#2A2A2A] transition-colors"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-4 flex-1">
                  <div className="mt-0.5 text-[#718096]">
                    {WEATHER_ICONS[delay.weatherType] || WEATHER_ICONS.other}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-1">
                      <StatusBadge
                        variant={
                          WEATHER_DELAY_TYPE_VARIANT[delay.weatherType] ??
                          "neutral"
                        }
                        label={delay.weatherType.replace(/_/g, " ")}
                      />
                      {delay.fullDayLost && (
                        <span className="text-[10px] px-2 py-0.5 bg-[#9E534F]/10 text-[#D4796E] font-medium uppercase tracking-wider">
                          Full Day
                        </span>
                      )}
                      {delay.reportedToOwner && (
                        <span className="flex items-center gap-1 text-[10px] text-[#4A9079]">
                          <CheckCircle className="h-3 w-3" />
                          Owner Notified
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-4 text-xs text-[#718096] mt-2">
                      <span className="flex items-center gap-1.5">
                        <Calendar className="h-3 w-3" />
                        {new Date(delay.delayDate).toLocaleDateString()}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Clock className="h-3 w-3" />
                        {Number(delay.hoursLost).toFixed(1)} hours lost
                      </span>
                      {delay.documenter && (
                        <span className="flex items-center gap-1.5">
                          <User className="h-3 w-3" />
                          {delay.documenter.name}
                        </span>
                      )}
                      {delay.dailyReport && (
                        <span className="flex items-center gap-1.5">
                          <FileText className="h-3 w-3" />
                          Linked to Daily Report
                        </span>
                      )}
                    </div>
                    {delay.description && (
                      <p className="text-xs text-[#718096] mt-2 line-clamp-2">
                        {delay.description}
                      </p>
                    )}
                    {delay.impactedTrades && (
                      <p className="text-xs text-[#A68B5B] mt-1">
                        Impacted: {delay.impactedTrades}
                      </p>
                    )}
                  </div>
                </div>

                {/* Delete action */}
                <button
                  onClick={() => {
                    if (
                      confirm(
                        "Delete this weather delay record? This cannot be undone.",
                      )
                    ) {
                      deleteMutation.mutate(delay.id);
                    }
                  }}
                  className="p-2 text-[#4A5568] hover:text-[#9E534F] hover:bg-[#9E534F]/10 transition-colors"
                  title="Delete"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#1A1A1A]">
              <h2 className="text-white font-medium">Log Weather Delay</h2>
              <button
                onClick={() => setShowCreate(false)}
                className="text-[#4A5568] hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Delay Date *
                  </label>
                  <input
                    type="date"
                    value={form.delayDate}
                    onChange={(e) =>
                      setForm({ ...form, delayDate: e.target.value })
                    }
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Weather Type *
                  </label>
                  <select
                    value={form.weatherType}
                    onChange={(e) =>
                      setForm({ ...form, weatherType: e.target.value })
                    }
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                  >
                    {WEATHER_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Hours Lost *
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="24"
                    value={form.hoursLost}
                    onChange={(e) =>
                      setForm({ ...form, hoursLost: e.target.value })
                    }
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.fullDayLost}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          fullDayLost: e.target.checked,
                          hoursLost: e.target.checked ? "8" : form.hoursLost,
                        })
                      }
                      className="w-4 h-4 border border-[#3A3A3A] bg-[#111111] accent-[#A68B5B]"
                    />
                    <span className="text-xs text-[#718096] uppercase tracking-wider">
                      Full Day Lost
                    </span>
                  </label>
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Impacted Trades
                </label>
                <input
                  type="text"
                  value={form.impactedTrades}
                  onChange={(e) =>
                    setForm({ ...form, impactedTrades: e.target.value })
                  }
                  placeholder="e.g., Concrete, Framing, Roofing"
                  className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Description
                </label>
                <textarea
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  rows={3}
                  placeholder="Describe how weather impacted work on site..."
                  className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors resize-none"
                />
              </div>
              <div className="flex items-center">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.reportedToOwner}
                    onChange={(e) =>
                      setForm({ ...form, reportedToOwner: e.target.checked })
                    }
                    className="w-4 h-4 border border-[#3A3A3A] bg-[#111111] accent-[#A68B5B]"
                  />
                  <span className="text-xs text-[#718096] uppercase tracking-wider">
                    Reported to Owner / Client
                  </span>
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-[#1A1A1A]">
              <button
                onClick={() => setShowCreate(false)}
                className="px-5 py-2.5 text-xs text-[#718096] hover:text-white transition-colors uppercase tracking-wider"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={
                  !form.delayDate || !form.hoursLost || createMutation.isPending
                }
                className="px-5 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider hover:bg-[#B89C6C] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {createMutation.isPending ? "Logging..." : "Log Delay"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
