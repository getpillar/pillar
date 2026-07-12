import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { formatCurrency, formatDate } from "@pillar/shared";
import { analyticsApi } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";
import {
  TrendingUp,
  TrendingDown,
  Minus,
  CalendarDays,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import type { ProjectForecast } from "@pillar/shared";

interface ProjectForecastCardProps {
  projectId: string;
}

export function ProjectForecastCard({ projectId }: ProjectForecastCardProps) {
  const queryClient = useQueryClient();
  const [isGenerating, setIsGenerating] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: projectKeys.forecast(projectId!),
    queryFn: () => analyticsApi.getProjectForecast(projectId),
    enabled: !!projectId,
  });

  const generateMutation = useMutation({
    mutationFn: () => analyticsApi.generateProjectForecast(projectId),
    onMutate: () => setIsGenerating(true),
    onSuccess: () => {
      toast.success("Forecast generation started", {
        description: "The forecast will be ready in a few moments.",
      });
      // In a real app we might poll or wait for websocket event, here we'll just invalidate after a delay
      setTimeout(() => {
        queryClient.invalidateQueries({
          queryKey: projectKeys.forecast(projectId!),
        });
        setIsGenerating(false);
      }, 3000);
    },
    onError: () => {
      toast.error("Failed to start forecast generation");
      setIsGenerating(false);
    },
  });

  const forecast = data?.data?.data as ProjectForecast | undefined;

  const getTrendIcon = (trend?: string) => {
    switch (trend) {
      case "improving":
        return <TrendingUp className="h-4 w-4 text-green-500" />;
      case "deteriorating":
        return <TrendingDown className="h-4 w-4 text-red-500" />;
      default:
        return <Minus className="h-4 w-4 text-gray-500" />;
    }
  };

  const getImpactColor = (impact: string) => {
    switch (impact) {
      case "critical":
        return "text-red-700 bg-red-100 border-red-200";
      case "high":
        return "text-red-600 bg-red-50 border-red-100";
      case "medium":
        return "text-yellow-700 bg-yellow-50 border-yellow-200";
      case "low":
      default:
        return "text-green-700 bg-green-50 border-green-200";
    }
  };

  return (
    <div className="rounded-xl border border-[#3A3A3A] bg-[#1A1A1A] p-6 shadow-sm flex flex-col h-full">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-medium text-white flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-[#A68B5B]" />
            Completion Forecaster
          </h2>
          <p className="text-sm text-gray-400 mt-1">
            Machine-learned ETA based on live signals
          </p>
        </div>
        <button
          onClick={() => generateMutation.mutate()}
          disabled={isGenerating || generateMutation.isPending}
          className="p-2 text-gray-400 hover:text-white hover:bg-[#2A2A2A] rounded-lg transition-colors disabled:opacity-50"
          title="Regenerate Forecast"
        >
          <RefreshCw
            className={`h-4 w-4 ${isGenerating ? "animate-spin" : ""}`}
          />
        </button>
      </div>

      {isLoading ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#A68B5B] border-t-transparent" />
        </div>
      ) : !forecast ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
          <AlertTriangle className="h-8 w-8 text-gray-500 mb-3" />
          <p className="text-gray-400 text-sm mb-4">
            No forecast data available
          </p>
          <button
            onClick={() => generateMutation.mutate()}
            disabled={isGenerating || generateMutation.isPending}
            className="px-4 py-2 bg-[#2A2A2A] hover:bg-[#3A3A3A] text-white rounded-lg text-sm transition-colors"
          >
            Generate Initial Forecast
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-6 flex-1">
          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 rounded-lg bg-[#2A2A2A] border border-[#3A3A3A]">
              <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">
                Predicted ETA (P50)
              </p>
              <p className="text-2xl font-semibold text-white">
                {formatDate(forecast.predictedEndDate)}
              </p>
              <p className="text-xs text-gray-500 mt-2 flex items-center gap-1">
                P80: {formatDate(forecast.p80Date)}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-[#2A2A2A] border border-[#3A3A3A]">
              <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">
                Cost at Completion
              </p>
              <p className="text-2xl font-semibold text-white">
                {formatCurrency(Number(forecast.predictedCostAtCompletion))}
              </p>
              <p className="text-xs text-gray-500 mt-2 flex items-center gap-1">
                Trend: {getTrendIcon(forecast.trendDirection)}
                <span className="capitalize">{forecast.trendDirection}</span>
              </p>
            </div>
          </div>

          <div className="mt-2">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-medium text-white">
                Schedule Risk Score
              </h3>
              <span
                className={`text-lg font-semibold ${Number(forecast.scheduleRiskScore) > 50 ? "text-red-400" : "text-green-400"}`}
              >
                {Number(forecast.scheduleRiskScore).toFixed(1)} / 100
              </span>
            </div>

            <div className="h-2 w-full bg-[#2A2A2A] rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-1000 ${
                  Number(forecast.scheduleRiskScore) > 75
                    ? "bg-red-500"
                    : Number(forecast.scheduleRiskScore) > 40
                      ? "bg-yellow-500"
                      : "bg-green-500"
                }`}
                style={{
                  width: `${Math.min(100, Math.max(0, Number(forecast.scheduleRiskScore)))}%`,
                }}
              />
            </div>
          </div>

          {forecast.topFactors && forecast.topFactors.length > 0 && (
            <div className="mt-auto pt-4 border-t border-[#3A3A3A]">
              <h3 className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-3">
                Top Risk Factors
              </h3>
              <div className="space-y-2">
                {forecast.topFactors.map((factor, idx) => (
                  <div key={idx} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-gray-200">
                        {factor.factor}
                      </span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full border ${getImpactColor(factor.impact)} capitalize`}
                      >
                        {factor.impact}
                      </span>
                    </div>
                    {factor.description && (
                      <p className="text-xs text-gray-500">
                        {factor.description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="text-[10px] text-gray-600 text-right mt-2">
            Last updated: {new Date(forecast.snapshotDate).toLocaleString()}
          </div>
        </div>
      )}
    </div>
  );
}
