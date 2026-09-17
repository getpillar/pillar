import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ShieldAlert,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Minus,
  RefreshCw,
  Clock,
  CheckCircle2,
  DollarSign,
  HardHat,
  Package,
  FileText,
  ArrowLeft,
  Activity,
  AlertCircle,
  FileCheck2,
} from "lucide-react";
import { toast } from "sonner";
import { analyticsApi, projectsApi } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";
import type {
  ProjectRiskScore,
  ActiveRisk,
  RiskRecommendation,
} from "@pillar/shared";

function getTier(score: number): {
  label: string;
  badge: string;
  bg: string;
  text: string;
  border: string;
} {
  if (score >= 70) {
    return {
      label: "Critical",
      badge: "bg-rose-950/60 text-rose-300 border-rose-600/40",
      bg: "bg-rose-500/10",
      text: "text-rose-400",
      border: "border-rose-500/30",
    };
  }
  if (score >= 45) {
    return {
      label: "High",
      badge: "bg-amber-950/60 text-amber-300 border-amber-600/40",
      bg: "bg-amber-500/10",
      text: "text-amber-400",
      border: "border-amber-500/30",
    };
  }
  if (score >= 20) {
    return {
      label: "Medium",
      badge: "bg-sky-950/60 text-sky-300 border-sky-600/40",
      bg: "bg-sky-500/10",
      text: "text-sky-400",
      border: "border-sky-500/30",
    };
  }
  return {
    label: "Low",
    badge: "bg-emerald-950/60 text-emerald-300 border-emerald-600/40",
    bg: "bg-emerald-500/10",
    text: "text-emerald-400",
    border: "border-emerald-500/30",
  };
}

function getTrendDetails(trend?: string) {
  switch (trend) {
    case "improving":
      return {
        label: "Improving Risk Profile",
        icon: TrendingDown, // Decreasing risk is good
        color: "text-emerald-400",
      };
    case "deteriorating":
      return {
        label: "Deteriorating Risk Profile",
        icon: TrendingUp, // Increasing risk is alarming
        color: "text-rose-400",
      };
    case "stable":
    default:
      return {
        label: "Stable Risk Profile",
        icon: Minus,
        color: "text-zinc-400",
      };
  }
}

const SEVERITY_STYLES: Record<string, string> = {
  critical: "bg-rose-950/70 text-rose-300 border-rose-600/40",
  high: "bg-amber-950/70 text-amber-300 border-amber-600/40",
  medium: "bg-sky-950/70 text-sky-300 border-sky-600/40",
  low: "bg-zinc-800 text-zinc-300 border-zinc-700",
};

export function RiskRadarPage() {
  const { projectId = "" } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [isScanning, setIsScanning] = useState(false);

  // Fetch project basic details for title
  const { data: projectRes } = useQuery({
    queryKey: projectKeys.detail(projectId),
    queryFn: () => projectsApi.get(projectId),
    enabled: !!projectId,
  });

  const projectName = projectRes?.data?.data?.name || "Project";

  // Fetch Risk Radar score snapshot
  const {
    data: riskRes,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: projectKeys.riskRadar(projectId),
    queryFn: () => analyticsApi.getRiskRadar(projectId),
    enabled: !!projectId,
  });

  // Trigger scan & refresh mutation
  const scanMutation = useMutation({
    mutationFn: () => analyticsApi.generateRiskRadar(projectId),
    onMutate: () => setIsScanning(true),
    onSuccess: () => {
      toast.success("Risk Radar analysis started", {
        description:
          "Scanning live project signals across 6 operational vectors.",
      });
      // Poll / re-fetch after a short buffer to capture updated calculation
      setTimeout(() => {
        queryClient.invalidateQueries({
          queryKey: projectKeys.riskRadar(projectId),
        });
        setIsScanning(false);
      }, 1500);
    },
    onError: (err: unknown) => {
      toast.error("Failed to generate risk scan", {
        description:
          err instanceof Error
            ? err.message
            : "Service temporarily unavailable.",
      });
      setIsScanning(false);
    },
  });

  const rawData = riskRes?.data;
  const riskRadar: ProjectRiskScore | null =
    rawData && typeof rawData === "object" && "data" in rawData
      ? (rawData as { data: ProjectRiskScore | null }).data
      : (rawData as ProjectRiskScore | null) || null;

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto p-6 space-y-6 animate-pulse">
        <div className="h-8 w-64 bg-zinc-800/60 rounded" />
        <div className="h-48 w-full bg-[#111111] border border-[#222222] rounded-xl" />
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {[...Array(5)].map((_, i) => (
            <div
              key={i}
              className="h-32 bg-[#111111] border border-[#222222] rounded-xl"
            />
          ))}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="max-w-7xl mx-auto p-6">
        <div className="bg-[#111111] border border-red-500/30 rounded-xl p-8 text-center max-w-xl mx-auto">
          <AlertCircle className="w-10 h-10 text-rose-400 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-white mb-2">
            Failed to Load Risk Radar
          </h2>
          <p className="text-sm text-zinc-400 mb-6">
            {error instanceof Error
              ? error.message
              : "Unable to retrieve analytics risk models for this project."}
          </p>
          <button
            onClick={() => refetch()}
            className="px-4 py-2 text-xs font-semibold uppercase tracking-wider bg-[#1A1A1A] hover:bg-[#222222] text-[#A68B5B] border border-[#A68B5B]/30 rounded-lg transition-colors inline-flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" /> Retry Analysis
          </button>
        </div>
      </div>
    );
  }

  const overall = Number(riskRadar?.overallScore ?? 0);
  const tier = getTier(overall);
  const trend = getTrendDetails(riskRadar?.trendDirection);
  const TrendIcon = trend.icon;

  const subScores = [
    {
      title: "Schedule Risk",
      score: Number(riskRadar?.scheduleRiskScore ?? 0),
      icon: Clock,
      description: "Delays, overdue milestones & RFI bottlenecks",
    },
    {
      title: "Financial Risk",
      score: Number(riskRadar?.financialRiskScore ?? 0),
      icon: DollarSign,
      description: "Budget overruns & purchase order slippage",
    },
    {
      title: "Safety Risk",
      score: Number(riskRadar?.safetyRiskScore ?? 0),
      icon: HardHat,
      description: "Incidents, near-misses & jobsite hazard trends",
    },
    {
      title: "Quality Risk",
      score: Number(riskRadar?.qualityRiskScore ?? 0),
      icon: Activity,
      description: "Failed inspections & unaddressed re-inspections",
    },
    {
      title: "Compliance Risk",
      score: Number(riskRadar?.complianceRiskScore ?? 0),
      icon: FileCheck2,
      description: "Expired certificates of insurance & vendor certs",
    },
  ];

  const signalSources = [
    {
      label: "Overdue RFIs",
      icon: Clock,
      category: "schedule",
      description:
        "Unanswered requests past due date blocking project engineering.",
    },
    {
      label: "Failed Inspections",
      icon: Activity,
      category: "quality",
      description: "Open non-conformances with potential stop-work impact.",
    },
    {
      label: "Overdue Purchase Orders",
      icon: Package,
      category: "financial",
      description:
        "Procurement items past delivery date risking crew stand-by.",
    },
    {
      label: "Over-Budget Cost Codes",
      icon: DollarSign,
      category: "financial",
      description:
        "Budget line items exceeding estimated threshold commitments.",
    },
    {
      label: "Safety Incidents",
      icon: HardHat,
      category: "safety",
      description: "30-day recorded jobsite OSHA and company safety events.",
    },
    {
      label: "Expired Compliance",
      icon: FileCheck2,
      category: "compliance",
      description: "Lapsed subcontractor insurance certificates and licenses.",
    },
  ];

  const activeRisks: ActiveRisk[] = riskRadar?.activeRisks || [];
  const recommendations: RiskRecommendation[] =
    riskRadar?.recommendations || [];

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-8">
      {/* Top Breadcrumb & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#222222] pb-6">
        <div>
          <div className="flex items-center gap-2 text-xs text-zinc-400 mb-2">
            <Link
              to={`/projects/${projectId}`}
              className="hover:text-white transition-colors inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to {projectName}</span>
            </Link>
            <span>/</span>
            <span className="text-[#A68B5B] font-medium">Risk Radar</span>
          </div>

          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-[#A68B5B]/10 border border-[#A68B5B]/20 text-[#A68B5B]">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold text-white tracking-tight">
                Compound Risk Radar
              </h1>
              <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
                Holistic operational risk synthesis across 6 live telemetry
                streams
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {riskRadar?.snapshotDate && (
            <div className="text-right hidden md:block">
              <span className="text-[11px] uppercase tracking-wider text-zinc-500 block">
                Last Evaluated
              </span>
              <span className="text-xs text-zinc-300 font-mono">
                {new Date(riskRadar.snapshotDate).toLocaleDateString(
                  undefined,
                  {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  },
                )}
              </span>
            </div>
          )}

          <button
            onClick={() => scanMutation.mutate()}
            disabled={isScanning || scanMutation.isPending}
            className="px-4 py-2.5 bg-[#A68B5B] hover:bg-[#8F7547] text-black font-medium text-xs sm:text-sm rounded-lg shadow transition-all duration-200 flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw
              className={`w-4 h-4 ${
                isScanning || scanMutation.isPending ? "animate-spin" : ""
              }`}
            />
            <span>
              {isScanning || scanMutation.isPending
                ? "Scanning Signals..."
                : "Scan & Refresh"}
            </span>
          </button>
        </div>
      </div>

      {/* Empty State Banner when no scan exists */}
      {!riskRadar ? (
        <div className="rounded-xl border border-[#2A2A2A] bg-[#111111] p-10 text-center space-y-4">
          <div className="inline-flex p-4 rounded-full bg-[#A68B5B]/10 text-[#A68B5B]">
            <Activity className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-semibold text-white">
            No Risk Radar Scan Available
          </h2>
          <p className="text-sm text-zinc-400 max-w-lg mx-auto leading-relaxed">
            Run your first compound risk scan for <strong>{projectName}</strong>{" "}
            to correlate overdue RFIs, failed inspections, delayed POs, budget
            deviations, safety incidents, and insurance compliance.
          </p>
          <button
            onClick={() => scanMutation.mutate()}
            disabled={isScanning || scanMutation.isPending}
            className="mt-4 px-5 py-2.5 bg-[#A68B5B] hover:bg-[#8F7547] text-black font-semibold text-sm rounded-lg transition-colors inline-flex items-center gap-2"
          >
            <RefreshCw
              className={`w-4 h-4 ${
                isScanning || scanMutation.isPending ? "animate-spin" : ""
              }`}
            />
            <span>Run Initial Risk Scan</span>
          </button>
        </div>
      ) : (
        <>
          {/* Executive Overall Score Card */}
          <div className="rounded-xl border border-[#222222] bg-gradient-to-b from-[#141414] to-[#0D0D0D] p-6 shadow-xl">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              {/* Score Gauge */}
              <div className="lg:col-span-4 flex flex-col items-center sm:items-start sm:border-r border-[#222222] sm:pr-8">
                <span className="text-xs uppercase font-semibold tracking-wider text-zinc-400 mb-2">
                  Compound Project Risk Score
                </span>
                <div className="flex items-baseline gap-3">
                  <span className="text-6xl font-bold tracking-tight text-white font-mono">
                    {overall.toFixed(1)}
                  </span>
                  <span className="text-zinc-500 text-lg">/ 100</span>
                </div>

                <div className="flex items-center gap-2.5 mt-3">
                  <span
                    className={`px-2.5 py-1 text-xs font-semibold uppercase tracking-wider rounded-md border ${tier.badge}`}
                  >
                    {tier.label} Risk Tier
                  </span>
                  <div
                    className={`flex items-center gap-1 text-xs font-medium ${trend.color}`}
                  >
                    <TrendIcon className="w-3.5 h-3.5" />
                    <span>{trend.label}</span>
                  </div>
                </div>
              </div>

              {/* High-level status narrative */}
              <div className="lg:col-span-8 space-y-3">
                <h3 className="text-base font-medium text-white">
                  Executive Risk Synthesis
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  {overall >= 70
                    ? "Critical operational exposure detected. Severe multi-vector blockers threaten baseline completion schedule and liability boundaries. Immediate intervention mandated."
                    : overall >= 45
                      ? "Elevated operational risk signals detected across multiple disciplines. Proactive resolution of RFIs, inspections, or budget overruns recommended."
                      : overall >= 20
                        ? "Moderate project risk parameters. The majority of operational disciplines remain within manageable contingency thresholds."
                        : "Nominal operational exposure. Field operations, compliance certifications, and budget code items are currently performing within design margins."}
                </p>

                {/* Progress bar representing risk severity */}
                <div className="space-y-1.5 pt-2">
                  <div className="flex justify-between text-[11px] text-zinc-500 uppercase tracking-wider">
                    <span>Safe (0)</span>
                    <span>Moderate (35)</span>
                    <span>Elevated (70)</span>
                    <span>Critical (100)</span>
                  </div>
                  <div className="w-full h-2.5 bg-zinc-900 rounded-full overflow-hidden border border-zinc-800">
                    <div
                      className={`h-full transition-all duration-500 rounded-full ${
                        overall >= 70
                          ? "bg-rose-500"
                          : overall >= 45
                            ? "bg-amber-500"
                            : overall >= 20
                              ? "bg-sky-500"
                              : "bg-emerald-500"
                      }`}
                      style={{ width: `${Math.min(overall, 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 5 Domain Risk Sub-Scores */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-400 mb-4">
              Domain Risk Sub-Scores
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {subScores.map((item) => {
                const ItemIcon = item.icon;
                const itemTier = getTier(item.score);

                return (
                  <div
                    key={item.title}
                    className="rounded-xl border border-[#222222] bg-[#111111] p-4 flex flex-col justify-between hover:border-[#333333] transition-all"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <div className="p-2 rounded-lg bg-white/[0.04] text-[#A68B5B]">
                          <ItemIcon className="w-4 h-4" />
                        </div>
                        <span
                          className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${itemTier.badge}`}
                        >
                          {itemTier.label}
                        </span>
                      </div>
                      <span className="text-xs text-zinc-400 font-medium block">
                        {item.title}
                      </span>
                      <div className="flex items-baseline gap-1.5 mt-1">
                        <span className="text-2xl font-bold text-white font-mono">
                          {item.score.toFixed(0)}
                        </span>
                        <span className="text-xs text-zinc-500">/ 100</span>
                      </div>
                      <p className="text-[11px] text-zinc-500 mt-2 line-clamp-2">
                        {item.description}
                      </p>
                    </div>

                    <div className="w-full h-1.5 bg-zinc-900 rounded-full overflow-hidden mt-4">
                      <div
                        className={`h-full ${
                          item.score >= 70
                            ? "bg-rose-500"
                            : item.score >= 45
                              ? "bg-amber-500"
                              : item.score >= 20
                                ? "bg-sky-500"
                                : "bg-emerald-500"
                        }`}
                        style={{ width: `${Math.min(item.score, 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 6 Signal Sources Grid */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                Monitored Signal Sources (6 Telemetry Vectors)
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {signalSources.map((source) => {
                const Icon = source.icon;
                return (
                  <div
                    key={source.label}
                    className="rounded-xl border border-[#222222] bg-[#111111]/80 p-4 flex items-start gap-3.5 hover:bg-[#151515] transition-colors"
                  >
                    <div className="p-2 rounded-lg bg-[#A68B5B]/10 text-[#A68B5B] shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-medium text-white">
                        {source.label}
                      </h4>
                      <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                        {source.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Grid: Active Risks & Recommendations */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Active Identified Risks */}
            <div className="lg:col-span-7 rounded-xl border border-[#222222] bg-[#111111] p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[#222222] pb-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-semibold text-white uppercase tracking-wider">
                    Active Identified Risks
                  </h3>
                </div>
                <span className="text-xs text-zinc-400 bg-white/[0.05] px-2 py-0.5 rounded">
                  {activeRisks.length} Detected
                </span>
              </div>

              {activeRisks.length === 0 ? (
                <div className="py-8 text-center text-zinc-500 text-xs">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500/50 mx-auto mb-2" />
                  No critical active risk signals currently flagged for this
                  project.
                </div>
              ) : (
                <div className="space-y-3">
                  {activeRisks.map((risk, index) => {
                    const sevStyle =
                      SEVERITY_STYLES[risk.severity] || SEVERITY_STYLES.medium;

                    return (
                      <div
                        key={index}
                        className="rounded-lg border border-[#222222] bg-white/[0.02] p-3.5 flex items-start justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${sevStyle}`}
                            >
                              {risk.severity}
                            </span>
                            <span className="text-[11px] text-zinc-500 uppercase tracking-wider font-medium">
                              {risk.category}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-zinc-200 leading-snug">
                            {risk.description}
                          </p>
                        </div>

                        {risk.impactScore !== undefined && (
                          <div className="shrink-0 text-right">
                            <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">
                              Impact
                            </span>
                            <span className="text-xs font-mono font-bold text-amber-400">
                              {risk.impactScore}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Actionable Recommendations */}
            <div className="lg:col-span-5 rounded-xl border border-[#222222] bg-[#111111] p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[#222222] pb-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#A68B5B]" />
                  <h3 className="text-sm font-semibold text-white uppercase tracking-wider">
                    Mitigation Actions
                  </h3>
                </div>
                <span className="text-xs text-zinc-400 bg-white/[0.05] px-2 py-0.5 rounded">
                  {recommendations.length} Recommended
                </span>
              </div>

              {recommendations.length === 0 ? (
                <div className="py-8 text-center text-zinc-500 text-xs">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500/50 mx-auto mb-2" />
                  All operational metrics within standard operating tolerances.
                </div>
              ) : (
                <div className="space-y-3">
                  {recommendations.map((rec, index) => (
                    <div
                      key={index}
                      className="rounded-lg border border-[#222222] bg-white/[0.02] p-3.5 space-y-1.5"
                    >
                      <h4 className="text-xs sm:text-sm font-semibold text-white flex items-center gap-1.5">
                        <span className="text-[#A68B5B]">#{index + 1}</span>
                        {rec.action}
                      </h4>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        {rec.rationale}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
