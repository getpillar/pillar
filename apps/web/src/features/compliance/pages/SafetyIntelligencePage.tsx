import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { safetyIntelligenceApi } from "@/lib/api";
import {
  AlertTriangle,
  ShieldAlert,
  Activity,
  TrendingUp,
  TrendingDown,
  ThermometerSun,
  ShieldCheck,
} from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
} from "recharts";

import type {
  RiskFactor,
  SafetyRecommendation,
  SubcontractorRisk,
} from "@buildtrack/shared";

function RiskGauge({ score }: { score: number }) {
  // Color based on score: <40 Green, 40-70 Yellow, >70 Red
  const getColor = (s: number) => {
    if (s < 40) return "text-green-500";
    if (s < 70) return "text-amber-500";
    return "text-red-500";
  };

  const getBgColor = (s: number) => {
    if (s < 40) return "bg-green-100 border-green-200";
    if (s < 70) return "bg-amber-100 border-amber-200";
    return "bg-red-100 border-red-200";
  };

  const color = getColor(score);
  const bgColor = getBgColor(score);

  return (
    <div
      className={`flex flex-col items-center justify-center p-8 rounded-full aspect-square border-4 shadow-inner ${bgColor} max-w-[200px] mx-auto`}
    >
      <span className="text-sm font-medium text-gray-500 mb-1 uppercase tracking-wider">
        Risk Score
      </span>
      <span className={`text-6xl font-black ${color}`}>
        {Math.round(score)}
      </span>
      <span className="text-xs text-gray-400 mt-2">/ 100</span>
    </div>
  );
}

export function SafetyIntelligencePage() {
  const { projectId } = useParams<{ projectId: string }>();

  // If we're at a global level (no projectId), ideally we'd show a tenant-wide overview.
  // For now, we expect this to be accessed within a project context.
  const resolvedProjectId = projectId || "";

  const { data: snapshot, isLoading } = useQuery({
    queryKey: ["safety-intelligence-dashboard", resolvedProjectId],
    queryFn: () => safetyIntelligenceApi.getDashboard(resolvedProjectId),
    enabled: !!resolvedProjectId,
  });

  const { data: trendsData } = useQuery({
    queryKey: ["safety-intelligence-trends", resolvedProjectId],
    queryFn: () => safetyIntelligenceApi.getTrends(resolvedProjectId),
    enabled: !!resolvedProjectId,
  });

  if (!resolvedProjectId) {
    return (
      <div className="p-8 text-center text-gray-500">
        Please select a project to view safety intelligence.
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="p-8 text-center text-gray-500 animate-pulse">
        <Activity className="mx-auto h-10 w-10 text-gray-300 mb-4 animate-spin" />
        Analyzing safety data and computing risk metrics...
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="p-8 text-center text-gray-500">
        No safety data available for this project yet.
      </div>
    );
  }

  // Parse JSON fields
  const riskFactors: RiskFactor[] =
    typeof snapshot.riskFactors === "string"
      ? JSON.parse(snapshot.riskFactors as string)
      : snapshot.riskFactors;
  const recommendations: SafetyRecommendation[] =
    typeof snapshot.recommendations === "string"
      ? JSON.parse(snapshot.recommendations as string)
      : snapshot.recommendations;
  const subcontractorRisks: SubcontractorRisk[] =
    typeof snapshot.subcontractorRisks === "string"
      ? JSON.parse(snapshot.subcontractorRisks as string)
      : snapshot.subcontractorRisks;
  const weatherCorrelation =
    typeof snapshot.weatherCorrelation === "string"
      ? JSON.parse(snapshot.weatherCorrelation as string)
      : snapshot.weatherCorrelation;

  const hasCriticalRecommendation = recommendations.some(
    (r) => r.priority === "critical",
  );

  const trendData = (trendsData || []).map((t) => ({
    date: new Date(t.snapshotDate).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    }),
    score: Number(t.overallRiskScore),
    incidents: t.totalIncidents,
  }));

  const weatherData = Object.entries(
    weatherCorrelation?.incidentsByWeather || {},
  ).map(([condition, count]) => ({
    condition,
    count: Number(count),
  }));

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <ShieldAlert className="h-6 w-6 text-blue-600" />
            Predictive Safety Intelligence
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            AI-driven risk analysis and proactive safety recommendations.
          </p>
        </div>
      </div>

      {hasCriticalRecommendation && (
        <div className="bg-red-50 border-l-4 border-red-600 p-4 rounded-r-lg flex items-start gap-3">
          <AlertTriangle className="h-6 w-6 text-red-600 shrink-0" />
          <div>
            <h3 className="text-red-800 font-bold">
              Safety Stand-Down Recommended
            </h3>
            <p className="text-red-700 text-sm mt-1">
              Elevated risk factors or recent severe incidents have triggered a
              critical alert. Review the recommendations below immediately.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Core Risk Gauge */}
        <div className="bg-white border border-gray-200 rounded-xl p-6 flex flex-col justify-center items-center">
          <RiskGauge score={Number(snapshot.overallRiskScore)} />
          <div className="mt-6 flex items-center gap-2 text-sm font-medium text-gray-600">
            Trend:
            {snapshot.trendDirection === "improving" ? (
              <span className="text-green-600 flex items-center">
                <TrendingDown className="h-4 w-4 mr-1" /> Improving
              </span>
            ) : snapshot.trendDirection === "deteriorating" ? (
              <span className="text-red-600 flex items-center">
                <TrendingUp className="h-4 w-4 mr-1" /> Deteriorating
              </span>
            ) : (
              <span className="text-gray-500 flex items-center">Stable</span>
            )}
          </div>
        </div>

        {/* Quick Stats */}
        <div className="md:col-span-2 grid grid-cols-2 gap-4">
          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <h3 className="text-sm font-medium text-gray-500 uppercase tracking-wide">
              30-Day Incidents
            </h3>
            <div className="mt-2 text-3xl font-bold text-gray-900">
              {snapshot.totalIncidents}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
              <div className="bg-gray-50 p-2 rounded">
                <span className="text-gray-500 block text-xs">Near Misses</span>
                <span className="font-semibold">{snapshot.nearMissCount}</span>
              </div>
              <div className="bg-orange-50 p-2 rounded">
                <span className="text-orange-700 block text-xs">First Aid</span>
                <span className="font-semibold">{snapshot.firstAidCount}</span>
              </div>
              <div className="bg-red-50 p-2 rounded">
                <span className="text-red-700 block text-xs">Recordable</span>
                <span className="font-semibold">
                  {snapshot.recordableCount}
                </span>
              </div>
              <div className="bg-red-100 p-2 rounded">
                <span className="text-red-900 block text-xs">Lost Time</span>
                <span className="font-semibold">{snapshot.lostTimeCount}</span>
              </div>
            </div>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-5">
            <h3 className="text-sm font-medium text-gray-500 uppercase tracking-wide">
              OSHA Rates
            </h3>
            <div className="mt-4 space-y-4">
              <div>
                <div className="flex justify-between items-end mb-1">
                  <span className="text-sm font-medium text-gray-700">
                    TRIR
                  </span>
                  <span className="text-xl font-bold text-gray-900">
                    {Number(snapshot.totalRecordableRate || 0).toFixed(2)}
                  </span>
                </div>
                <p className="text-xs text-gray-500">
                  Total Recordable Incident Rate
                </p>
              </div>
              <div className="border-t border-gray-100 pt-4">
                <div className="flex justify-between items-end mb-1">
                  <span className="text-sm font-medium text-gray-700">
                    DART
                  </span>
                  <span className="text-xl font-bold text-gray-900">
                    {Number(snapshot.dartRate || 0).toFixed(2)}
                  </span>
                </div>
                <p className="text-xs text-gray-500">
                  Days Away, Restricted or Transferred
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recommendations */}
        <div className="bg-white border border-gray-200 rounded-xl p-6">
          <h3 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-green-600" />
            Actionable Recommendations
          </h3>
          {recommendations.length === 0 ? (
            <p className="text-sm text-gray-500">
              No urgent recommendations at this time. Keep up the safe work!
            </p>
          ) : (
            <div className="space-y-4">
              {recommendations.map((rec, i) => (
                <div
                  key={i}
                  className="border border-gray-100 rounded-lg p-4 shadow-sm"
                >
                  <div className="flex items-center gap-2 mb-2">
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider ${
                        rec.priority === "critical"
                          ? "bg-red-100 text-red-700"
                          : rec.priority === "high"
                            ? "bg-orange-100 text-orange-700"
                            : rec.priority === "medium"
                              ? "bg-amber-100 text-amber-700"
                              : "bg-blue-100 text-blue-700"
                      }`}
                    >
                      {rec.priority}
                    </span>
                    <span className="font-semibold text-gray-900">
                      {rec.action}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600">{rec.reason}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Risk Factors */}
        <div className="bg-white border border-gray-200 rounded-xl p-6">
          <h3 className="text-lg font-bold text-gray-900 mb-4">
            Top Risk Factors
          </h3>
          {riskFactors.length === 0 ? (
            <p className="text-sm text-gray-500">
              No significant risk factors identified.
            </p>
          ) : (
            <div className="space-y-4">
              {riskFactors.map((rf, i) => (
                <div key={i}>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm font-medium text-gray-700">
                      {rf.factor}
                    </span>
                    <span className="text-xs font-bold text-gray-500">
                      Impact: {rf.score}
                    </span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div
                      className="bg-amber-500 h-2 rounded-full"
                      style={{ width: `${rf.score}%` }}
                    ></div>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">{rf.description}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Trend Chart */}
        <div className="bg-white border border-gray-200 rounded-xl p-6">
          <h3 className="text-lg font-bold text-gray-900 mb-4">
            Historical Risk Trend
          </h3>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#E5E7EB"
                />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 12, fill: "#6B7280" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fontSize: 12, fill: "#6B7280" }}
                  axisLine={false}
                  tickLine={false}
                  domain={[0, 100]}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fontSize: 12, fill: "#6B7280" }}
                  axisLine={false}
                  tickLine={false}
                />
                <RechartsTooltip
                  contentStyle={{
                    borderRadius: "8px",
                    border: "none",
                    boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)",
                  }}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="score"
                  stroke="#EF4444"
                  strokeWidth={3}
                  dot={{ r: 4 }}
                  activeDot={{ r: 6 }}
                  name="Risk Score"
                />
                <Line
                  yAxisId="right"
                  type="step"
                  dataKey="incidents"
                  stroke="#3B82F6"
                  strokeWidth={2}
                  dot={false}
                  name="Incidents"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Weather Correlation */}
        <div className="bg-white border border-gray-200 rounded-xl p-6">
          <h3 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
            <ThermometerSun className="h-5 w-5 text-orange-500" />
            Weather Correlation
          </h3>
          {weatherData.length === 0 ? (
            <p className="text-sm text-gray-500 flex items-center justify-center h-[200px]">
              No weather correlation data available.
            </p>
          ) : (
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={weatherData}
                  layout="vertical"
                  margin={{ top: 0, right: 0, left: 40, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    horizontal={false}
                    stroke="#E5E7EB"
                  />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 12, fill: "#6B7280" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    dataKey="condition"
                    type="category"
                    tick={{ fontSize: 12, fill: "#374151" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <RechartsTooltip
                    cursor={{ fill: "#F3F4F6" }}
                    contentStyle={{
                      borderRadius: "8px",
                      border: "none",
                      boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)",
                    }}
                  />
                  <Bar
                    dataKey="count"
                    fill="#F59E0B"
                    radius={[0, 4, 4, 0]}
                    barSize={24}
                    name="Incidents"
                  >
                    {weatherData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={entry.count >= 2 ? "#EF4444" : "#F59E0B"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Optional: Subcontractor Risks could be a table at the bottom */}
      {subcontractorRisks.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-6">
          <h3 className="text-lg font-bold text-gray-900 mb-4">
            Subcontractor Risk Breakdown
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="pb-3 font-medium text-gray-500">
                    Subcontractor
                  </th>
                  <th className="pb-3 font-medium text-gray-500">Incidents</th>
                  <th className="pb-3 font-medium text-gray-500">Risk Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {subcontractorRisks.map((sub) => (
                  <tr key={sub.subcontractorId}>
                    <td className="py-3 font-medium text-gray-900">
                      {sub.name}
                    </td>
                    <td className="py-3 text-gray-600">{sub.incidentCount}</td>
                    <td className="py-3">
                      <span
                        className={`px-2 py-1 rounded text-xs font-bold ${
                          sub.riskScore > 70
                            ? "bg-red-100 text-red-700"
                            : sub.riskScore > 40
                              ? "bg-amber-100 text-amber-700"
                              : "bg-green-100 text-green-700"
                        }`}
                      >
                        {sub.riskScore.toFixed(1)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
