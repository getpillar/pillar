import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  DollarSign,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Lightbulb,
  RefreshCw,
  Building2,
  Calendar,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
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
import { formatCurrency } from "@pillar/shared";
import { PageHeader } from "@/components/ui/PageHeader";
import { useCashFlow } from "@/features/finance/hooks/useCashFlow";

function formatSafeDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

export function CashFlowPage() {
  const {
    routeProjectId,
    activeProjectId,
    activeProject,
    selectedProjectId,
    setSelectedProjectId,
    projects,
    isLoadingProjects,
    forecast,
    filteredProjections,
    summaryMetrics,
    timeHorizon,
    setTimeHorizon,
    isLoadingForecast,
    isGenerating,
    generateForecast,
  } = useCashFlow();

  const [showScheduleTable, setShowScheduleTable] = useState(false);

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
      const currentVal = payload[0].value;
      return (
        <div className="bg-[#111111] border border-[#262626] p-3 rounded-lg shadow-2xl min-w-[200px]">
          <p className="text-[#A0AEC0] text-xs mb-1.5 font-medium">
            {formatSafeDate(label || "")}
          </p>
          <div className="flex items-center justify-between gap-4 py-1 border-b border-[#1A1A1A]">
            <span className="text-xs text-[#718096]">Cash Position:</span>
            <span
              className={`text-sm font-semibold ${
                currentVal < 0 ? "text-rose-400" : "text-emerald-400"
              }`}
            >
              {formatCurrency(currentVal)}
            </span>
          </div>
          <div className="mt-2 space-y-1 text-xs">
            <div className="flex items-center justify-between text-emerald-400">
              <span>Receivables Inflow:</span>
              <span>+{formatCurrency(payload[0].payload.inflows)}</span>
            </div>
            <div className="flex items-center justify-between text-rose-400">
              <span>Disbursements Outflow:</span>
              <span>-{formatCurrency(payload[0].payload.outflows)}</span>
            </div>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12 animate-in fade-in duration-200">
      {/* Top Breadcrumb when in project context */}
      {routeProjectId && (
        <Link
          to={`/projects/${routeProjectId}`}
          className="inline-flex items-center gap-2 text-sm text-[#718096] hover:text-[#A68B5B] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Project Overview
        </Link>
      )}

      {/* Page Header */}
      <PageHeader
        label="Finance & Treasury"
        title="Cash Flow Forecasting"
        description="Deterministic 90-day cash position model, simulating expected payment application receivables, purchase order disbursements, retainage releases, and burn rate."
        actions={
          <div className="flex items-center gap-3">
            {/* Horizon Filter */}
            <div className="flex items-center bg-[#111111] border border-[#1A1A1A] rounded-lg p-1">
              {([30, 60, 90] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setTimeHorizon(days)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                    timeHorizon === days
                      ? "bg-[#A68B5B] text-black shadow-sm"
                      : "text-[#718096] hover:text-white"
                  }`}
                >
                  {days}D
                </button>
              ))}
            </div>

            {/* Regenerate Forecast Button */}
            <button
              type="button"
              onClick={generateForecast}
              disabled={isGenerating || !activeProjectId}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-black bg-[#A68B5B] hover:bg-[#b89d6c] rounded-lg shadow-sm transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <RefreshCw
                className={`h-4 w-4 ${isGenerating ? "animate-spin" : ""}`}
              />
              {isGenerating ? "Simulating..." : "Regenerate Forecast"}
            </button>
          </div>
        }
      />

      {/* Project Selector (when accessing globally or switching projects) */}
      {!routeProjectId && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl border border-[#1A1A1A] bg-[#0A0A0A]">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-[#A68B5B]/10 border border-[#A68B5B]/20 flex items-center justify-center text-[#A68B5B]">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#718096] uppercase tracking-wider">
                Select Project
              </p>
              <p className="text-sm text-white font-medium">
                {activeProject?.name || "Choose a project to inspect cash flow"}
              </p>
            </div>
          </div>

          <div className="w-full sm:w-72">
            <label htmlFor="cash-flow-project-select" className="sr-only">
              Select Project
            </label>
            <select
              id="cash-flow-project-select"
              value={selectedProjectId || activeProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              disabled={isLoadingProjects}
              className="w-full px-3 py-2 bg-[#111111] border border-[#1A1A1A] rounded-lg text-sm text-white focus:outline-none focus:border-[#A68B5B] transition-colors"
            >
              {projects.map(
                (proj: { id: string; name: string; status: string }) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.name} ({proj.status})
                  </option>
                ),
              )}
            </select>
          </div>
        </div>
      )}

      {/* Loading State */}
      {isLoadingForecast || (isLoadingProjects && !activeProjectId) ? (
        <div className="flex flex-col items-center justify-center p-16 rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] space-y-4">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#A68B5B] border-t-transparent" />
          <p className="text-sm text-[#718096]">
            Calculating deterministic cash flow simulation...
          </p>
        </div>
      ) : !forecast ? (
        /* Empty State */
        <div className="p-12 text-center rounded-xl border border-dashed border-[#1A1A1A] bg-[#0A0A0A] space-y-4">
          <div className="mx-auto w-12 h-12 rounded-full bg-[#141414] border border-[#262626] flex items-center justify-center text-[#A68B5B]">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-lg font-medium text-white">
              No Cash Flow Forecast Found
            </h3>
            <p className="text-sm text-[#718096] max-w-md mx-auto mt-1">
              Run a deterministic simulation to aggregate ledger starting
              balances, pending pay apps, purchase orders, and retainage
              releases.
            </p>
          </div>
          <button
            type="button"
            onClick={generateForecast}
            disabled={isGenerating || !activeProjectId}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-black bg-[#A68B5B] hover:bg-[#b89d6c] rounded-lg shadow-sm transition-all"
          >
            <RefreshCw
              className={`h-4 w-4 ${isGenerating ? "animate-spin" : ""}`}
            />
            {isGenerating ? "Simulating..." : "Generate 90-Day Forecast"}
          </button>
        </div>
      ) : (
        /* Main Dashboard Content */
        <div className="space-y-6">
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Current Cash Position */}
            <div className="rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] p-5 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
                  Starting Cash Balance
                </span>
                <div className="p-2 rounded-lg bg-[#A68B5B]/10 text-[#A68B5B]">
                  <DollarSign className="h-4 w-4" />
                </div>
              </div>
              <p
                className={`text-2xl font-bold tracking-tight ${
                  summaryMetrics.currentPosition < 0
                    ? "text-rose-400"
                    : "text-white"
                }`}
              >
                {formatCurrency(summaryMetrics.currentPosition)}
              </p>
              <p className="text-xs text-[#718096]">
                Current ledger credit/debit baseline
              </p>
            </div>

            {/* Minimum Position */}
            <div className="rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] p-5 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
                  Lowest Projected Dip ({timeHorizon}D)
                </span>
                <div
                  className={`p-2 rounded-lg ${
                    summaryMetrics.minPosition < 0
                      ? "bg-rose-950/30 text-rose-400"
                      : "bg-emerald-950/30 text-emerald-400"
                  }`}
                >
                  {summaryMetrics.minPosition < 0 ? (
                    <TrendingDown className="h-4 w-4" />
                  ) : (
                    <TrendingUp className="h-4 w-4" />
                  )}
                </div>
              </div>
              <p
                className={`text-2xl font-bold tracking-tight ${
                  summaryMetrics.minPosition < 0
                    ? "text-rose-400"
                    : "text-emerald-400"
                }`}
              >
                {formatCurrency(summaryMetrics.minPosition)}
              </p>
              <p className="text-xs text-[#718096]">
                {summaryMetrics.minPosition < 0
                  ? "Liquidity shortfall risk identified"
                  : "Solvent throughout projection window"}
              </p>
            </div>

            {/* Total Inflows */}
            <div className="rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] p-5 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
                  Total Inflows ({timeHorizon}D)
                </span>
                <div className="p-2 rounded-lg bg-emerald-950/30 text-emerald-400">
                  <TrendingUp className="h-4 w-4" />
                </div>
              </div>
              <p className="text-2xl font-bold tracking-tight text-emerald-400">
                +{formatCurrency(summaryMetrics.totalInflows)}
              </p>
              <p className="text-xs text-[#718096]">
                Approved &amp; submitted payment apps
              </p>
            </div>

            {/* Total Outflows */}
            <div className="rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] p-5 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#718096]">
                  Total Outflows ({timeHorizon}D)
                </span>
                <div className="p-2 rounded-lg bg-rose-950/30 text-rose-400">
                  <TrendingDown className="h-4 w-4" />
                </div>
              </div>
              <p className="text-2xl font-bold tracking-tight text-rose-400">
                -{formatCurrency(summaryMetrics.totalOutflows)}
              </p>
              <p className="text-xs text-[#718096]">
                POs, retainage releases &amp; burn rate
              </p>
            </div>
          </div>

          {/* Interactive Chart Card */}
          <div className="rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#1A1A1A]">
              <div>
                <h3 className="text-base font-semibold text-white">
                  Deterministic Liquidity Trajectory
                </h3>
                <p className="text-xs text-[#718096]">
                  Simulated closing daily cash position over the next{" "}
                  {timeHorizon} days
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#A68B5B]" />
                  <span className="text-[#A0AEC0]">Cash Position</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-0.5 w-4 bg-rose-500 border-dashed" />
                  <span className="text-[#A0AEC0]">Zero Liquidity Line</span>
                </div>
              </div>
            </div>

            <div className="h-[320px] w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={filteredProjections}
                  margin={{ top: 10, right: 10, left: 10, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="cashFill" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="5%"
                        stopColor="#A68B5B"
                        stopOpacity={0.35}
                      />
                      <stop
                        offset="95%"
                        stopColor="#A68B5B"
                        stopOpacity={0.0}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#1A1A1A"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="date"
                    stroke="#4A5568"
                    fontSize={11}
                    tickFormatter={(val) =>
                      new Date(val).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                      })
                    }
                    minTickGap={25}
                  />
                  <YAxis
                    stroke="#4A5568"
                    fontSize={11}
                    tickFormatter={(val) => `$${(val / 1000).toFixed(0)}k`}
                    width={65}
                  />
                  <Tooltip content={<CustomTooltip />} />
                  <ReferenceLine
                    y={0}
                    stroke="#EF4444"
                    strokeDasharray="4 4"
                    label={{
                      value: "Break-even ($0)",
                      fill: "#EF4444",
                      fontSize: 10,
                      position: "insideBottomRight",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="projectedCashPosition"
                    stroke="#A68B5B"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#cashFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Two-Column Insights: Cash Gaps & AI Recommendations */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Liquidity Gap Alerts */}
            <div className="rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#1A1A1A]">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-amber-500" />
                  <h3 className="text-base font-semibold text-white">
                    Liquidity Gap Alerts
                  </h3>
                </div>
                <span className="text-xs px-2 py-0.5 rounded-full bg-[#1A1A1A] text-[#A0AEC0] border border-[#262626]">
                  {forecast.cashGapAlerts?.length || 0} Alert
                  {(forecast.cashGapAlerts?.length || 0) === 1 ? "" : "s"}
                </span>
              </div>

              {forecast.cashGapAlerts && forecast.cashGapAlerts.length > 0 ? (
                <div className="space-y-3">
                  {forecast.cashGapAlerts.map((alert, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-lg bg-rose-950/20 border border-rose-900/40 flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#A0AEC0] flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-rose-400" />
                          {formatSafeDate(alert.date)}
                        </span>
                        <span className="text-xs font-bold px-2 py-0.5 rounded bg-rose-950/40 text-rose-400 border border-rose-800/40">
                          Shortfall: -{formatCurrency(Math.abs(alert.amount))}
                        </span>
                      </div>
                      <p className="text-sm text-[#CBD5E1]">
                        {alert.description}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center space-y-2">
                  <ShieldCheck className="h-8 w-8 text-emerald-500 mx-auto opacity-80" />
                  <p className="text-sm font-medium text-white">
                    No Liquidity Shortfalls Detected
                  </p>
                  <p className="text-xs text-[#718096]">
                    Projected reserves remain safely above the deficit threshold
                    over the simulated horizon.
                  </p>
                </div>
              )}
            </div>

            {/* AI Treasury Recommendations */}
            <div className="rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#1A1A1A]">
                <div className="flex items-center gap-2">
                  <Lightbulb className="h-5 w-5 text-[#A68B5B]" />
                  <h3 className="text-base font-semibold text-white">
                    Treasury Recommendations
                  </h3>
                </div>
                <span className="text-xs px-2 py-0.5 rounded-full bg-[#1A1A1A] text-[#A0AEC0] border border-[#262626]">
                  {forecast.recommendations?.length || 0} Action
                  {(forecast.recommendations?.length || 0) === 1 ? "" : "s"}
                </span>
              </div>

              {forecast.recommendations &&
              forecast.recommendations.length > 0 ? (
                <div className="space-y-3">
                  {forecast.recommendations.map((rec, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-lg bg-[#111111] border border-[#1A1A1A] hover:border-[#262626] transition-colors flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">
                          {rec.action}
                        </span>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded bg-emerald-950/30 text-emerald-400 border border-emerald-800/30">
                          +{formatCurrency(rec.impact)} Impact
                        </span>
                      </div>
                      <p className="text-xs text-[#718096] leading-relaxed">
                        {rec.description}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center space-y-2">
                  <Lightbulb className="h-8 w-8 text-[#718096] mx-auto opacity-60" />
                  <p className="text-sm font-medium text-white">
                    No Actionable Recommendations
                  </p>
                  <p className="text-xs text-[#718096]">
                    Disbursements and receivables are currently well-balanced.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Collapsible Daily Breakdown Table */}
          <div className="rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] overflow-hidden shadow-sm">
            <button
              type="button"
              onClick={() => setShowScheduleTable((prev) => !prev)}
              className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-white/[0.02] transition-colors"
            >
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Daily Simulation Schedule ({filteredProjections.length} Days)
                </h3>
                <p className="text-xs text-[#718096]">
                  Inspect exact receivables, disbursements, and closing balance
                  day-by-day
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold text-[#A68B5B]">
                <span>{showScheduleTable ? "Collapse" : "Expand"}</span>
                {showScheduleTable ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </div>
            </button>

            {showScheduleTable && (
              <div className="border-t border-[#1A1A1A] max-h-[400px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#111111] border-b border-[#1A1A1A] text-[#718096] font-semibold uppercase tracking-wider">
                    <tr>
                      <th className="px-6 py-3">Date</th>
                      <th className="px-6 py-3 text-right">Inflows</th>
                      <th className="px-6 py-3 text-right">Outflows</th>
                      <th className="px-6 py-3 text-right">Net Day Change</th>
                      <th className="px-6 py-3 text-right">Closing Position</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1A1A]">
                    {filteredProjections.map((day) => {
                      const net = day.inflows - day.outflows;
                      return (
                        <tr
                          key={day.date}
                          className="hover:bg-white/[0.01] transition-colors"
                        >
                          <td className="px-6 py-3 text-white font-medium">
                            {formatSafeDate(day.date)}
                          </td>
                          <td className="px-6 py-3 text-right text-emerald-400 font-medium">
                            {day.inflows > 0
                              ? `+${formatCurrency(day.inflows)}`
                              : "$0.00"}
                          </td>
                          <td className="px-6 py-3 text-right text-rose-400 font-medium">
                            {day.outflows > 0
                              ? `-${formatCurrency(day.outflows)}`
                              : "$0.00"}
                          </td>
                          <td
                            className={`px-6 py-3 text-right font-medium ${
                              net > 0
                                ? "text-emerald-400"
                                : net < 0
                                  ? "text-rose-400"
                                  : "text-[#718096]"
                            }`}
                          >
                            {net > 0
                              ? `+${formatCurrency(net)}`
                              : formatCurrency(net)}
                          </td>
                          <td
                            className={`px-6 py-3 text-right font-bold ${
                              day.projectedCashPosition < 0
                                ? "text-rose-400"
                                : "text-white"
                            }`}
                          >
                            {formatCurrency(day.projectedCashPosition)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
