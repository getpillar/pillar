import {
  Sparkles,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  ShieldAlert,
  DollarSign,
  Activity,
  Calendar,
  Layers,
} from "lucide-react";
import type { AIHealthStatus } from "@pillar/shared";
import { useProjectAIHealth } from "../hooks/useProjectAIHealth";

interface ProjectHealthScoreDashboardProps {
  projectId: string;
  className?: string;
}

const STATUS_CONFIG: Record<
  AIHealthStatus,
  { label: string; bg: string; text: string; border: string; dot: string }
> = {
  HEALTHY: {
    label: "Healthy",
    bg: "bg-emerald-950/40",
    text: "text-emerald-400",
    border: "border-emerald-500/30",
    dot: "bg-emerald-400",
  },
  AT_RISK: {
    label: "At Risk",
    bg: "bg-amber-950/40",
    text: "text-amber-400",
    border: "border-amber-500/30",
    dot: "bg-amber-400",
  },
  CRITICAL: {
    label: "Critical",
    bg: "bg-rose-950/40",
    text: "text-rose-400",
    border: "border-rose-500/30",
    dot: "bg-rose-500",
  },
  OFF_TRACK: {
    label: "Off Track",
    bg: "bg-red-950/40",
    text: "text-red-400",
    border: "border-red-500/30",
    dot: "bg-red-500",
  },
};

const SEVERITY_BADGES: Record<string, string> = {
  critical: "bg-rose-950/60 text-rose-300 border-rose-600/40",
  high: "bg-amber-950/60 text-amber-300 border-amber-600/40",
  medium: "bg-sky-950/60 text-sky-300 border-sky-600/40",
  low: "bg-zinc-900 text-zinc-400 border-zinc-700",
};

export function ProjectHealthScoreDashboard({
  projectId,
  className = "",
}: ProjectHealthScoreDashboardProps) {
  const {
    assessment,
    isLoading,
    isError,
    error,
    refetch,
    reevaluate,
    isEvaluating,
  } = useProjectAIHealth(projectId);

  if (isLoading) {
    return <DashboardLoadingSkeleton />;
  }

  if (isError || !assessment) {
    return (
      <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded p-6 text-center">
        <div className="inline-flex p-3 rounded-full bg-amber-500/10 text-amber-400 mb-3">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <h3 className="text-sm font-semibold text-white">
          AI Health Assessment Temporarily Unavailable
        </h3>
        <p className="text-xs text-zinc-400 max-w-md mx-auto mt-1 mb-4">
          {error instanceof Error
            ? error.message
            : "Unable to reach the health evaluation service."}
        </p>
        <button
          onClick={() => refetch()}
          className="px-4 py-2 text-xs font-semibold uppercase tracking-wider bg-[#111] hover:bg-[#1A1A1A] text-[#A68B5B] border border-[#A68B5B]/30 rounded transition-colors inline-flex items-center gap-2"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Retry Assessment
        </button>
      </div>
    );
  }

  const statusConfig =
    STATUS_CONFIG[assessment.status] || STATUS_CONFIG.HEALTHY;
  const cpiHealthy = assessment.evm.costPerformanceIndex >= 1.0;
  const spiHealthy = assessment.evm.schedulePerformanceIndex >= 1.0;

  return (
    <div
      className={`bg-[#0A0A0A] border border-[#1A1A1A] rounded overflow-hidden ${className}`}
      data-testid="project-health-dashboard"
    >
      {/* Top Header Bar */}
      <div className="p-5 border-b border-[#1A1A1A] flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-[#0E0E0E] to-[#0A0A0A]">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded bg-gradient-to-br from-[#A68B5B]/20 to-amber-500/10 border border-[#A68B5B]/40 text-[#D4AF37]">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold tracking-wider text-white uppercase">
                Project AI Health & Performance Intelligence
              </h2>
              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full border border-[#A68B5B]/30 bg-[#A68B5B]/10 text-[#D4AF37]">
                EVM + Risk Radar
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Continuous multi-factor analysis across Earned Value, compound
              risk radar, and jobsite operations
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Status Badge */}
          <div
            className={`px-3 py-1 rounded-full border flex items-center gap-2 ${statusConfig.bg} ${statusConfig.border}`}
          >
            <span
              className={`w-2 h-2 rounded-full animate-pulse ${statusConfig.dot}`}
            />
            <span
              className={`text-xs font-bold uppercase tracking-wider ${statusConfig.text}`}
            >
              {statusConfig.label}
            </span>
          </div>

          {/* Re-evaluate Action */}
          <button
            onClick={() => reevaluate()}
            disabled={isEvaluating}
            className="px-3 py-1.5 text-[11px] font-semibold tracking-wider uppercase border border-[#262626] bg-[#141414] hover:border-[#A68B5B]/50 text-zinc-200 hover:text-white rounded transition-colors disabled:opacity-50 inline-flex items-center gap-1.5 shadow-sm"
            title="Recompute EVM metrics and request AI executive synthesis"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isEvaluating ? "animate-spin text-[#A68B5B]" : ""}`}
            />
            <span>{isEvaluating ? "Analyzing..." : "Re-evaluate"}</span>
          </button>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="p-6 space-y-6">
        {/* Row 1: KPI Triad (Composite Score, CPI, SPI) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Composite Health Gauge Card */}
          <div className="bg-[#111111] border border-[#1E1E1E] rounded p-4 relative overflow-hidden flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs uppercase font-bold tracking-wider text-zinc-400">
                Composite Health Score
              </span>
              <div className="flex items-center gap-1 text-[11px] font-mono">
                {assessment.trend === "improving" ? (
                  <span className="text-emerald-400 flex items-center gap-0.5">
                    <TrendingUp className="w-3.5 h-3.5" /> Improving
                  </span>
                ) : assessment.trend === "deteriorating" ? (
                  <span className="text-rose-400 flex items-center gap-0.5">
                    <TrendingDown className="w-3.5 h-3.5" /> Deteriorating
                  </span>
                ) : (
                  <span className="text-zinc-400 flex items-center gap-0.5">
                    <Activity className="w-3.5 h-3.5" /> Stable
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-baseline gap-3 my-2">
              <span
                className={`text-4xl font-extrabold tracking-tight ${
                  assessment.compositeScore >= 80
                    ? "text-emerald-400"
                    : assessment.compositeScore >= 60
                      ? "text-amber-400"
                      : "text-rose-400"
                }`}
              >
                {assessment.compositeScore}
              </span>
              <span className="text-sm font-semibold text-zinc-500">/ 100</span>
            </div>

            {/* Score Progress Bar */}
            <div className="w-full bg-[#1A1A1A] h-2 rounded-full overflow-hidden my-1">
              <div
                className={`h-full transition-all duration-500 ${
                  assessment.compositeScore >= 80
                    ? "bg-emerald-500"
                    : assessment.compositeScore >= 60
                      ? "bg-amber-500"
                      : "bg-rose-500"
                }`}
                style={{
                  width: `${Math.min(100, Math.max(0, assessment.compositeScore))}%`,
                }}
              />
            </div>

            {/* Micro Factors */}
            <div className="grid grid-cols-4 gap-1 text-center pt-3 border-t border-[#1E1E1E] mt-3">
              <div>
                <span className="text-[10px] text-zinc-500 block">Sched</span>
                <span className="text-xs font-mono font-bold text-zinc-300">
                  {assessment.operationalFactors.scheduleScore}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-zinc-500 block">Budget</span>
                <span className="text-xs font-mono font-bold text-zinc-300">
                  {assessment.operationalFactors.budgetScore}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-zinc-500 block">RFI</span>
                <span className="text-xs font-mono font-bold text-zinc-300">
                  {assessment.operationalFactors.rfiScore}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-zinc-500 block">Safety</span>
                <span
                  className={`text-xs font-mono font-bold ${
                    assessment.operationalFactors.openSafetyIncidents > 0
                      ? "text-rose-400"
                      : "text-zinc-300"
                  }`}
                >
                  {assessment.operationalFactors.safetyScore}
                </span>
              </div>
            </div>
          </div>

          {/* EVM Cost Performance Index (CPI) */}
          <div className="bg-[#111111] border border-[#1E1E1E] rounded p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-bold tracking-wider text-zinc-400 flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5 text-zinc-500" /> Cost Index
                (CPI)
              </span>
              <span
                className={`text-[10px] px-2 py-0.5 rounded font-mono font-semibold uppercase ${
                  cpiHealthy
                    ? "bg-emerald-950/60 text-emerald-300"
                    : "bg-rose-950/60 text-rose-300"
                }`}
              >
                {cpiHealthy ? "Under Budget" : "Over Budget"}
              </span>
            </div>

            <div className="flex items-baseline gap-2 my-2">
              <span
                className={`text-4xl font-extrabold tracking-tight font-mono ${
                  cpiHealthy ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {assessment.evm.costPerformanceIndex.toFixed(2)}
              </span>
              <span className="text-xs text-zinc-500">Target: ≥ 1.00</span>
            </div>

            <div className="space-y-1 pt-2 border-t border-[#1E1E1E] text-xs">
              <div className="flex justify-between text-zinc-400">
                <span>Actual Cost (AC):</span>
                <span className="font-mono text-zinc-200">
                  ${assessment.evm.actualCost.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Est. at Completion (EAC):</span>
                <span className="font-mono text-zinc-200">
                  ${assessment.evm.estimateAtCompletion.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Variance (VAC):</span>
                <span
                  className={`font-mono font-semibold ${
                    assessment.evm.varianceAtCompletion >= 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }`}
                >
                  {assessment.evm.varianceAtCompletion >= 0 ? "+" : ""}$
                  {assessment.evm.varianceAtCompletion.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* EVM Schedule Performance Index (SPI) */}
          <div className="bg-[#111111] border border-[#1E1E1E] rounded p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase font-bold tracking-wider text-zinc-400 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-zinc-500" /> Schedule
                Index (SPI)
              </span>
              <span
                className={`text-[10px] px-2 py-0.5 rounded font-mono font-semibold uppercase ${
                  spiHealthy
                    ? "bg-emerald-950/60 text-emerald-300"
                    : "bg-amber-950/60 text-amber-300"
                }`}
              >
                {spiHealthy ? "Ahead of Schedule" : "Behind Schedule"}
              </span>
            </div>

            <div className="flex items-baseline gap-2 my-2">
              <span
                className={`text-4xl font-extrabold tracking-tight font-mono ${
                  spiHealthy ? "text-emerald-400" : "text-amber-400"
                }`}
              >
                {assessment.evm.schedulePerformanceIndex.toFixed(2)}
              </span>
              <span className="text-xs text-zinc-500">Target: ≥ 1.00</span>
            </div>

            <div className="space-y-1 pt-2 border-t border-[#1E1E1E] text-xs">
              <div className="flex justify-between text-zinc-400">
                <span>Actual Progress:</span>
                <span className="font-mono text-zinc-200">
                  {assessment.evm.actualProgressPercentage}%
                </span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Planned Progress:</span>
                <span className="font-mono text-zinc-200">
                  {assessment.evm.plannedProgressPercentage}%
                </span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Progress Pacing Gap:</span>
                <span
                  className={`font-mono font-semibold ${
                    assessment.evm.actualProgressPercentage >=
                    assessment.evm.plannedProgressPercentage
                      ? "text-emerald-400"
                      : "text-amber-400"
                  }`}
                >
                  {assessment.evm.actualProgressPercentage -
                    assessment.evm.plannedProgressPercentage >
                  0
                    ? "+"
                    : ""}
                  {assessment.evm.actualProgressPercentage -
                    assessment.evm.plannedProgressPercentage}
                  %
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Row 2: Compound Risk Radar Breakdown */}
        <div className="bg-[#111111] border border-[#1E1E1E] rounded p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-xs font-bold tracking-wider text-white uppercase flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#A68B5B]" />
                Compound Risk Radar Dimensions
              </h3>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Composite Multi-Axis Evaluation (Lower score = lower risk
                liability)
              </p>
            </div>
            <div className="text-right font-mono">
              <span className="text-xs text-zinc-400">Composite Risk: </span>
              <span className="text-sm font-bold text-white">
                {assessment.riskRadar.overallScore.toFixed(1)} / 100
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <RiskDimensionBar
              label="Schedule Risk"
              score={assessment.riskRadar.scheduleRiskScore}
              highlight={assessment.riskRadar.scheduleRiskScore >= 40}
            />
            <RiskDimensionBar
              label="Financial Risk"
              score={assessment.riskRadar.financialRiskScore}
              highlight={assessment.riskRadar.financialRiskScore >= 40}
            />
            <RiskDimensionBar
              label="Jobsite Safety Risk"
              score={assessment.riskRadar.safetyRiskScore}
              highlight={assessment.riskRadar.safetyRiskScore >= 30}
            />
            <RiskDimensionBar
              label="Compliance & Permits"
              score={assessment.riskRadar.complianceRiskScore}
              highlight={assessment.riskRadar.complianceRiskScore >= 40}
            />
          </div>
        </div>

        {/* Row 3: AI Executive Assessment */}
        <div className="bg-gradient-to-br from-[#12110D] to-[#0E0E0E] border border-[#A68B5B]/30 rounded p-5 relative overflow-hidden">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#D4AF37]" />
              <h3 className="text-xs font-bold tracking-wider text-[#D4AF37] uppercase">
                AI Executive Trajectory Assessment
              </h3>
            </div>
            <span className="text-[10px] font-mono text-zinc-400">
              {assessment.isAiGenerated
                ? "AI Synthesized"
                : "Deterministic Engine"}{" "}
              •{" "}
              {new Date(assessment.generatedAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>

          <p className="text-sm text-zinc-200 leading-relaxed font-normal">
            {assessment.executiveSummary}
          </p>

          {/* Top Risk Drivers Chips */}
          {assessment.keyRiskDrivers.length > 0 && (
            <div className="mt-4 pt-4 border-t border-[#262118]">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block mb-2">
                Active Impact Drivers:
              </span>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {assessment.keyRiskDrivers.map((driver) => (
                  <div
                    key={driver.id}
                    className="p-2.5 rounded bg-[#161410] border border-[#2D281E] flex items-start gap-2.5 text-xs"
                  >
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] uppercase font-bold border shrink-0 mt-0.5 ${
                        SEVERITY_BADGES[driver.severity] ||
                        SEVERITY_BADGES.medium
                      }`}
                    >
                      {driver.severity}
                    </span>
                    <div>
                      <span className="font-semibold text-zinc-200 block">
                        {driver.title}
                      </span>
                      <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                        {driver.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Row 4: AI Prioritized Corrective Actions */}
        {assessment.recommendedActions.length > 0 && (
          <div className="bg-[#111111] border border-[#1E1E1E] rounded p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#A68B5B]" />
                <h3 className="text-xs font-bold tracking-wider text-white uppercase">
                  Prioritized Corrective Recommendations
                </h3>
              </div>
              <span className="text-xs text-zinc-500 font-mono">
                {assessment.recommendedActions.length} Actions Available
              </span>
            </div>

            <div className="space-y-3">
              {assessment.recommendedActions.map((action, idx) => (
                <div
                  key={action.id || idx}
                  className="p-3.5 rounded bg-[#151515] border border-[#222] hover:border-[#A68B5B]/30 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded border ${
                          action.priority === "urgent"
                            ? "bg-rose-950/60 text-rose-300 border-rose-600/40"
                            : action.priority === "high"
                              ? "bg-amber-950/60 text-amber-300 border-amber-600/40"
                              : "bg-zinc-800 text-zinc-300 border-zinc-700"
                        }`}
                      >
                        {action.priority}
                      </span>
                      <h4 className="text-xs font-bold text-zinc-200">
                        {action.title}
                      </h4>
                    </div>
                    <p className="text-xs text-zinc-400 max-w-2xl">
                      {action.rationale}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 self-start sm:self-auto">
                    {action.estimatedCostImpact && (
                      <span className="text-[11px] font-mono text-zinc-400 bg-[#1A1A1A] px-2 py-1 rounded border border-[#262626]">
                        VAC Impact: $
                        {action.estimatedCostImpact.toLocaleString()}
                      </span>
                    )}
                    {action.estimatedScheduleImpactDays && (
                      <span className="text-[11px] font-mono text-zinc-400 bg-[#1A1A1A] px-2 py-1 rounded border border-[#262626]">
                        +{action.estimatedScheduleImpactDays}d recovery
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function RiskDimensionBar({
  label,
  score,
  highlight = false,
}: {
  label: string;
  score: number;
  highlight?: boolean;
}) {
  const rounded = Math.round(score);
  return (
    <div className="bg-[#151515] border border-[#222] p-3 rounded">
      <div className="flex justify-between items-center text-xs mb-1.5">
        <span className="text-zinc-400 font-medium">{label}</span>
        <span
          className={`font-mono font-bold ${highlight ? "text-amber-400" : "text-zinc-200"}`}
        >
          {rounded}/100
        </span>
      </div>
      <div className="w-full bg-[#202020] h-1.5 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            rounded >= 60
              ? "bg-rose-500"
              : rounded >= 35
                ? "bg-amber-500"
                : "bg-emerald-500"
          }`}
          style={{ width: `${Math.min(100, Math.max(0, rounded))}%` }}
        />
      </div>
    </div>
  );
}

function DashboardLoadingSkeleton() {
  return (
    <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded p-6 space-y-6 animate-pulse">
      <div className="flex items-center justify-between border-b border-[#1A1A1A] pb-4">
        <div className="h-6 w-64 bg-[#1E1E1E] rounded" />
        <div className="h-6 w-24 bg-[#1E1E1E] rounded-full" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-40 bg-[#111111] rounded border border-[#1E1E1E]" />
        <div className="h-40 bg-[#111111] rounded border border-[#1E1E1E]" />
        <div className="h-40 bg-[#111111] rounded border border-[#1E1E1E]" />
      </div>
      <div className="h-28 bg-[#111111] rounded border border-[#1E1E1E]" />
      <div className="h-32 bg-[#12110D] rounded border border-[#262118]" />
    </div>
  );
}
