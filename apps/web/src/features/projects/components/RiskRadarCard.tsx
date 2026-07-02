import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { analyticsApi } from "@/lib/api";
import { 
  Radar, 
  RadarChart, 
  PolarGrid, 
  PolarAngleAxis, 
  PolarRadiusAxis,
  ResponsiveContainer 
} from "recharts";
import { 
  ShieldAlert,
  TrendingUp, 
  TrendingDown,
  Minus,
  AlertTriangle,
  RefreshCw,
  Info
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
    queryKey: ["risk-radar", projectId],
    queryFn: () => analyticsApi.getRiskRadar(projectId),
    enabled: !!projectId,
  });

  const generateMutation = useMutation({
    mutationFn: () => analyticsApi.generateRiskRadar(projectId),
    onMutate: () => setIsGenerating(true),
    onSuccess: () => {
      toast.success("Risk radar generation started", {
        description: "The risk snapshot will be ready shortly."
      });
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["risk-radar", projectId] });
        setIsGenerating(false);
      }, 3000);
    },
    onError: () => {
      toast.error("Failed to generate risk radar");
      setIsGenerating(false);
    }
  });

  const riskScore = data?.data?.data as ProjectRiskScore | undefined;

  const renderTrendIcon = (trend?: string) => {
    switch (trend) {
      case "deteriorating":
        return <TrendingUp className="h-5 w-5 text-red-500" />;
      case "improving":
        return <TrendingDown className="h-5 w-5 text-green-500" />;
      default:
        return <Minus className="h-5 w-5 text-gray-400" />;
    }
  };

  const radarData = riskScore ? [
    { subject: "Schedule", A: riskScore.scheduleRiskScore, fullMark: 100 },
    { subject: "Financial", A: riskScore.financialRiskScore, fullMark: 100 },
    { subject: "Safety", A: riskScore.safetyRiskScore, fullMark: 100 },
    { subject: "Quality", A: riskScore.qualityRiskScore, fullMark: 100 },
    { subject: "Compliance", A: riskScore.complianceRiskScore, fullMark: 100 },
  ] : [];

  const severityColor = (severity: string) => {
    switch(severity) {
      case 'critical': return 'text-red-600 bg-red-100 border-red-200';
      case 'high': return 'text-orange-600 bg-orange-100 border-orange-200';
      case 'medium': return 'text-yellow-600 bg-yellow-100 border-yellow-200';
      case 'low': return 'text-blue-600 bg-blue-100 border-blue-200';
      default: return 'text-gray-600 bg-gray-100 border-gray-200';
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden col-span-full mt-8">
      <div className="px-6 py-5 border-b border-gray-200 flex justify-between items-center bg-gray-50/50">
        <div className="flex items-center space-x-2">
          <ShieldAlert className="h-5 w-5 text-red-500" />
          <h3 className="text-lg font-semibold text-gray-900">Compound Risk Radar</h3>
        </div>
        <button
          onClick={() => generateMutation.mutate()}
          disabled={isGenerating}
          className="flex items-center space-x-2 text-sm font-medium text-gray-600 hover:text-gray-900 bg-white border border-gray-200 px-3 py-1.5 rounded-lg shadow-sm disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`h-4 w-4 ${isGenerating ? "animate-spin" : ""}`} />
          <span>{isGenerating ? "Analyzing..." : "Run Analysis"}</span>
        </button>
      </div>

      <div className="p-6">
        {isLoading ? (
          <div className="flex justify-center items-center h-64">
            <RefreshCw className="h-8 w-8 text-indigo-500 animate-spin" />
          </div>
        ) : !riskScore ? (
          <div className="text-center py-12">
            <ShieldAlert className="mx-auto h-12 w-12 text-gray-300" />
            <h3 className="mt-2 text-sm font-semibold text-gray-900">No risk analysis found</h3>
            <p className="mt-1 text-sm text-gray-500">Run a compound risk analysis to identify potential project threats.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Risk Chart */}
            <div className="lg:col-span-1 border-r border-gray-100 pr-8">
              <div className="flex items-end justify-between mb-2">
                <div>
                  <p className="text-sm font-medium text-gray-500">Overall Risk Score</p>
                  <p className="text-4xl font-bold text-gray-900">{Number(riskScore.overallScore).toFixed(1)}<span className="text-lg text-gray-500 font-normal">/100</span></p>
                </div>
                <div className="flex flex-col items-center pb-1">
                  <span className="text-xs text-gray-500 font-medium mb-1 capitalize">{riskScore.trendDirection}</span>
                  {renderTrendIcon(riskScore.trendDirection)}
                </div>
              </div>
              
              <div className="h-64 w-full -ml-4">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart cx="50%" cy="50%" outerRadius="70%" data={radarData}>
                    <PolarGrid stroke="#e5e7eb" />
                    <PolarAngleAxis dataKey="subject" tick={{ fill: '#6b7280', fontSize: 12 }} />
                    <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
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
              <h4 className="text-sm font-semibold text-gray-900 mb-4 flex items-center">
                <AlertTriangle className="h-4 w-4 mr-2 text-orange-500" />
                Active Risk Vectors
              </h4>
              <div className="space-y-4">
                {riskScore.activeRisks.length > 0 ? (
                  riskScore.activeRisks.map((risk, idx) => (
                    <div key={idx} className="flex items-start">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border mr-3 mt-0.5 ${severityColor(risk.severity)}`}>
                        {risk.category.toUpperCase()}
                      </span>
                      <p className="text-sm text-gray-700">{risk.description}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-gray-500 italic">No significant active risks detected.</p>
                )}
              </div>
            </div>

            {/* Recommendations */}
            <div className="lg:col-span-1 pl-4 bg-blue-50/50 -my-6 -mr-6 p-6 border-l border-blue-100">
              <h4 className="text-sm font-semibold text-gray-900 mb-4 flex items-center text-blue-900">
                <Info className="h-4 w-4 mr-2 text-blue-600" />
                Recommended Actions
              </h4>
              <div className="space-y-4 overflow-y-auto max-h-[300px]">
                {riskScore.recommendations.length > 0 ? (
                  riskScore.recommendations.map((rec, idx) => (
                    <div key={idx} className="bg-white rounded-lg p-3 shadow-sm border border-blue-100">
                      <p className="text-sm font-semibold text-gray-900 mb-1">{rec.action}</p>
                      <p className="text-xs text-gray-600 leading-relaxed">{rec.rationale}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-gray-500 italic">No immediate actions required.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
