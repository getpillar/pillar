import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { analyticsApi } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";
import {
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
} from "recharts";
import {
  ShieldAlert,
  TrendingUp,
  TrendingDown,
  Minus,
  AlertTriangle,
  RefreshCw,
  Info,
} from "lucide-react";
import { toast } from "sonner";
import type { ProjectRiskScore } from "@pillar/shared";

interface RiskRadarCardProps {
  projectId: string;
}

export function RiskRadarCard({ projectId }: RiskRadarCardProps) {
  const queryClient = useQueryClient();
  const [isGenerating, setIsGenerating] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: projectKeys.riskRadar(projectId!),
    queryFn: () => analyticsApi.getRiskRadar(projectId),
    enabled: !!projectId,
  });

  const generateMutation = useMutation({
    mutationFn: () => analyticsApi.generateRiskRadar(projectId),
    onMutate: () => setIsGenerating(true),
    onSuccess: () => {
      toast.success("Risk radar generation started", {
        description: "The risk snapshot will be ready shortly.",
      });
      setTimeout(() => {
        queryClient.invalidateQueries({
          queryKey: projectKeys.riskRadar(projectId!),
        });
        setIsGenerating(false);
      }, 3000);
    },
    onError: () => {
      toast.error("Failed to generate risk radar");
      setIsGenerating(false);
    },
  });

  const riskScore = data?.data?.data as ProjectRiskScore | undefined;

  const renderTrendIcon = (trend?: string) => {
    switch (trend) {
      case "deteriorating":
        return <TrendingUp className="h-5 w-5 text-red-500" />;
      case "improving":
        return <TrendingDown className="h-5 w-5 text-green-500" />;
      default:
        return <Minus className="h-5 w-5 text-[#4A5568]" />;
    }
  };

  const radarData = riskScore
    ? [
        { subject: "Schedule", A: riskScore.scheduleRiskScore, fullMark: 100 },
        {
          subject: "Financial",
          A: riskScore.financialRiskScore,
          fullMark: 100,
        },
        { subject: "Safety", A: riskScore.safetyRiskScore, fullMark: 100 },
        { subject: "Quality", A: riskScore.qualityRiskScore, fullMark: 100 },
        {
          subject: "Compliance",
          A: riskScore.complianceRiskScore,
          fullMark: 100,
        },
      ]
    : [];

  const severityColor = (severity: string) => {
    switch (severity) {
      case "critical":
        return "text-red-400 bg-red-950/20 border-red-900/30";
      case "high":
        return "text-orange-400 bg-orange-950/20 border-orange-900/30";
      case "medium":
        return "text-yellow-400 bg-yellow-950/20 border-yellow-900/30";
      case "low":
        return "text-blue-400 bg-blue-950/20 border-blue-900/30";
      default:
        return "text-[#4A5568] bg-gray-950/20 border-gray-900/30";
    }
  };

  return (
    <div className="bg-[#111111] border border-[#1A1A1A] overflow-hidden col-span-full mt-8">
      <div className="px-6 py-5 border-b border-[#1A1A1A] flex justify-between items-center bg-[#0A0A0A]">
        <div className="flex items-center space-x-2">
          <ShieldAlert className="h-5 w-5 text-red-500" />
          <h3 className="text-lg font-semibold text-white">
            Compound Risk Radar
          </h3>
        </div>
        <button
          onClick={() => generateMutation.mutate()}
          disabled={isGenerating}
          className="flex items-center space-x-2 text-sm font-medium text-[#718096] hover:text-white bg-[#0A0A0A] border border-[#1A1A1A] px-3 py-1.5 rounded shadow-sm disabled:opacity-50 transition-colors hover:bg-[#111111]/[0.02]"
        >
          <RefreshCw
            className={`h-4 w-4 ${isGenerating ? "animate-spin" : ""}`}
          />
          <span>{isGenerating ? "Analyzing..." : "Run Analysis"}</span>
        </button>
      </div>

      <div className="p-6">
        {isLoading ? (
          <div className="flex justify-center items-center h-64">
            <RefreshCw className="h-8 w-8 text-[#A68B5B] animate-spin" />
          </div>
        ) : !riskScore ? (
          <div className="text-center py-12">
            <ShieldAlert className="mx-auto h-12 w-12 text-[#3A3A3A]" />
            <h3 className="mt-2 text-sm font-semibold text-white">
              No risk analysis found
            </h3>
            <p className="mt-1 text-sm text-[#718096]">
              Run a compound risk analysis to identify potential project
              threats.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Risk Chart */}
            <div className="lg:col-span-1 border-r border-[#1A1A1A] pr-8">
              <div className="flex items-end justify-between mb-2">
                <div>
                  <p className="text-sm font-medium text-[#718096]">
                    Overall Risk Score
                  </p>
                  <p className="text-4xl font-bold text-white">
                    {Number(riskScore.overallScore).toFixed(1)}
                    <span className="text-lg text-[#718096] font-normal">
                      /100
                    </span>
                  </p>
                </div>
                <div className="flex flex-col items-center pb-1">
                  <span className="text-xs text-[#718096] font-medium mb-1 capitalize">
                    {riskScore.trendDirection}
                  </span>
                  {renderTrendIcon(riskScore.trendDirection)}
                </div>
              </div>

              <div className="h-64 w-full -ml-4">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart
                    cx="50%"
                    cy="50%"
                    outerRadius="70%"
                    data={radarData}
                  >
                    <PolarGrid stroke="#1A1A1A" />
                    <PolarAngleAxis
                      dataKey="subject"
                      tick={{ fill: "#718096", fontSize: 12 }}
                    />
                    <PolarRadiusAxis
                      angle={30}
                      domain={[0, 100]}
                      tick={false}
                      axisLine={false}
                    />
                    <Radar
                      name="Risk"
                      dataKey="A"
                      stroke="#ef4444"
                      fill="#ef4444"
                      fillOpacity={0.4}
                    />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Active Risks */}
            <div className="lg:col-span-1 pl-4">
              <h4 className="text-sm font-semibold text-white mb-4 flex items-center">
                <AlertTriangle className="h-4 w-4 mr-2 text-orange-500" />
                Active Risk Vectors
              </h4>
              <div className="space-y-4">
                {riskScore.activeRisks.length > 0 ? (
                  riskScore.activeRisks.map((risk, idx) => (
                    <div key={idx} className="flex items-start">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] tracking-wider font-semibold border mr-3 mt-0.5 ${severityColor(risk.severity)}`}
                      >
                        {risk.category.toUpperCase()}
                      </span>
                      <p className="text-sm text-[#E1E1E1]">
                        {risk.description}
                      </p>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-[#718096] italic">
                    No significant active risks detected.
                  </p>
                )}
              </div>
            </div>

            {/* Recommendations */}
            <div className="lg:col-span-1 pl-4 bg-[#A68B5B]/[0.01] -my-6 -mr-6 p-6 border-l border-[#1A1A1A]">
              <h4 className="text-sm font-semibold text-white mb-4 flex items-center">
                <Info className="h-4 w-4 mr-2 text-[#A68B5B]" />
                Recommended Actions
              </h4>
              <div className="space-y-4 overflow-y-auto max-h-[300px] scrollbar-thin">
                {riskScore.recommendations.length > 0 ? (
                  riskScore.recommendations.map((rec, idx) => (
                    <div
                      key={idx}
                      className="bg-[#0A0A0A] rounded border border-[#1A1A1A] p-3 shadow-sm"
                    >
                      <p className="text-sm font-semibold text-white mb-1">
                        {rec.action}
                      </p>
                      <p className="text-xs text-[#718096] leading-relaxed">
                        {rec.rationale}
                      </p>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-[#718096] italic">
                    No immediate actions required.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
