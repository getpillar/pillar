import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { formatCurrency, formatDate } from "@pillar/shared";
import { CashFlowApi } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";
import {
  LineChartIcon,
  AlertTriangle,
  RefreshCw,
  Lightbulb,
} from "lucide-react";
import { toast } from "sonner";
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ReferenceLine,
  CartesianGrid,
} from "recharts";
import type { CashFlowForecast } from "@pillar/shared";

interface CashFlowProjectionCardProps {
  projectId: string;
}

export function CashFlowProjectionCard({
  projectId,
}: CashFlowProjectionCardProps) {
  const queryClient = useQueryClient();
  const [isGenerating, setIsGenerating] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: projectKeys.cashflowForecast(projectId!),
    queryFn: () => CashFlowApi.getLatestForecast(projectId),
    enabled: !!projectId,
  });

  const generateMutation = useMutation({
    mutationFn: () => CashFlowApi.generateForecast(projectId),
    onMutate: () => setIsGenerating(true),
    onSuccess: () => {
      toast.success("Cash flow projection started", {
        description: "The forecast will be ready in a few moments.",
      });
      setTimeout(() => {
        queryClient.invalidateQueries({
          queryKey: projectKeys.cashflowForecast(projectId!),
        });
        setIsGenerating(false);
      }, 3000);
    },
    onError: () => {
      toast.error("Failed to start projection generation");
      setIsGenerating(false);
    },
  });

  const forecast = data?.data?.data as CashFlowForecast | undefined;

  const CustomTooltip = ({
    active,
    payload,
    label,
  }: {
    active?: boolean;
    payload?: {
      value: number;
      payload: { inflows: number; outflows: number };
    }[];
    label?: string;
  }) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-[#1A1A1A] border border-[#3A3A3A] p-3 rounded-lg shadow-xl">
          <p className="text-gray-400 text-sm mb-2">
            {formatDate(label || "")}
          </p>
          <p className="text-white font-medium">
            Cash Position:{" "}
            <span
              className={
                payload[0].value < 0 ? "text-red-400" : "text-green-400"
              }
            >
              {formatCurrency(payload[0].value)}
            </span>
          </p>
          <div className="mt-2 pt-2 border-t border-[#3A3A3A] text-xs space-y-1">
            <p className="text-green-500">
              Inflows: +{formatCurrency(payload[0].payload.inflows)}
            </p>
            <p className="text-red-500">
              Outflows: -{formatCurrency(payload[0].payload.outflows)}
            </p>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="rounded-xl border border-[#3A3A3A] bg-[#1A1A1A] p-6 shadow-sm flex flex-col h-full col-span-2">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-medium text-white flex items-center gap-2">
            <LineChartIcon className="h-5 w-5 text-[#A68B5B]" />
            Cash Flow Intelligence
          </h2>
          <p className="text-sm text-gray-400 mt-1">
            Deterministic 90-day cash position model
          </p>
        </div>
        <button
          onClick={() => generateMutation.mutate()}
          disabled={isGenerating || generateMutation.isPending}
          className="p-2 text-gray-400 hover:text-white hover:bg-[#2A2A2A] rounded-lg transition-colors disabled:opacity-50"
          title="Regenerate Projection"
        >
          <RefreshCw
            className={`h-4 w-4 ${isGenerating ? "animate-spin" : ""}`}
          />
        </button>
      </div>

      {isLoading ? (
        <div className="flex-1 flex items-center justify-center min-h-[300px]">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#A68B5B] border-t-transparent" />
        </div>
      ) : !forecast ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-16">
          <AlertTriangle className="h-8 w-8 text-gray-500 mb-3" />
          <p className="text-gray-400 text-sm mb-4">
            No cash flow projection available
          </p>
          <button
            onClick={() => generateMutation.mutate()}
            disabled={isGenerating || generateMutation.isPending}
            className="px-4 py-2 bg-[#2A2A2A] hover:bg-[#3A3A3A] text-white rounded-lg text-sm transition-colors"
          >
            Generate Projection
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-6 flex-1">
          {/* Chart Section */}
          <div className="h-[250px] w-full mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={forecast.dailyProjections}
                margin={{ top: 5, right: 0, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="colorCash" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#A68B5B" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#A68B5B" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient
                    id="colorNegative"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="5%" stopColor="#EF4444" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#EF4444" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#2A2A2A"
                  vertical={false}
                />
                <XAxis
                  dataKey="date"
                  stroke="#6B7280"
                  fontSize={12}
                  tickFormatter={(val) =>
                    new Date(val).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    })
                  }
                  minTickGap={30}
                />
                <YAxis
                  stroke="#6B7280"
                  fontSize={12}
                  tickFormatter={(val) => `$${(val / 1000).toFixed(0)}k`}
                  width={60}
                />
                <Tooltip content={<CustomTooltip />} />
                <ReferenceLine y={0} stroke="#EF4444" strokeDasharray="3 3" />
                <Area
                  type="monotone"
                  dataKey="projectedCashPosition"
                  stroke="#A68B5B"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#colorCash)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-2 gap-6 mt-4">
            {/* Alerts Section */}
            <div>
              <h3 className="text-sm font-medium text-white flex items-center gap-2 mb-3">
                <AlertTriangle className="h-4 w-4 text-yellow-500" />
                Upcoming Cash Gaps
              </h3>
              {forecast.cashGapAlerts && forecast.cashGapAlerts.length > 0 ? (
                <div className="space-y-3">
                  {forecast.cashGapAlerts.slice(0, 3).map((alert, i) => (
                    <div
                      key={i}
                      className="p-3 rounded-lg bg-red-950/30 border border-red-900/50 flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-gray-400">
                          {formatDate(alert.date)}
                        </span>
                        <span className="text-sm font-medium text-red-400">
                          -{formatCurrency(Math.abs(alert.amount))}
                        </span>
                      </div>
                      <p className="text-sm text-gray-300">
                        {alert.description}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500 italic">
                  No cash gaps detected in the next 90 days.
                </p>
              )}
            </div>

            {/* Recommendations Section */}
            <div>
              <h3 className="text-sm font-medium text-white flex items-center gap-2 mb-3">
                <Lightbulb className="h-4 w-4 text-blue-400" />
                AI Recommendations
              </h3>
              {forecast.recommendations &&
              forecast.recommendations.length > 0 ? (
                <div className="space-y-3">
                  {forecast.recommendations.slice(0, 3).map((rec, i) => (
                    <div
                      key={i}
                      className="p-3 rounded-lg bg-blue-950/20 border border-blue-900/30 flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-blue-400">
                          {rec.action}
                        </span>
                        <span className="text-xs font-semibold text-green-400">
                          +{formatCurrency(rec.impact)} Impact
                        </span>
                      </div>
                      <p className="text-xs text-gray-400 mt-1">
                        {rec.description}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500 italic">
                  No optimizations currently recommended.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
