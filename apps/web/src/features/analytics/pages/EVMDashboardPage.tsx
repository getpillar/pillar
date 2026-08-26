import { useState, useMemo } from "react";
import { useParams, Link } from "react-router-dom";
import {
  TrendingUp,
  ArrowUpRight,
  RefreshCw,
  Search,
  Activity,
  BarChart3,
  PieChart as PieChartIcon,
  Sparkles,
  ArrowLeft,
  ChevronRight,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
  ReferenceLine,
} from "recharts";
import {
  usePortfolioEVM,
  useProjectEVM,
} from "@/features/analytics/hooks/useEVM";
import { formatCurrency } from "@pillar/shared";
import type { EVMHealthStatus } from "@pillar/shared";

const HEALTH_COLORS: Record<EVMHealthStatus, string> = {
  HEALTHY: "#4A9079", // Emerald
  COST_OVERRUN: "#C4786B", // Coral/Orange
  SCHEDULE_DELAY: "#6B8EC4", // Blue
  CRITICAL: "#9E534F", // Red
};

const HEALTH_LABELS: Record<EVMHealthStatus, string> = {
  HEALTHY: "Healthy",
  COST_OVERRUN: "Cost Overrun",
  SCHEDULE_DELAY: "Schedule Delay",
  CRITICAL: "Critical Risk",
};

export function EVMDashboardPage() {
  const { projectId: routeProjectId } = useParams<{ projectId?: string }>();
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    routeProjectId || null,
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const portfolioQuery = usePortfolioEVM();
  const projectQuery = useProjectEVM(selectedProjectId);

  const portfolioSummary = portfolioQuery.data?.summary;
  const projectMetrics = projectQuery.data?.metrics;

  // Active projects list from portfolio
  const allProjects = useMemo(() => {
    return portfolioSummary?.projects || [];
  }, [portfolioSummary]);

  // Filtered projects for portfolio table
  const filteredProjects = useMemo(() => {
    return allProjects.filter((p) => {
      const matchesSearch = p.projectName
        .toLowerCase()
        .includes(searchQuery.toLowerCase());
      const matchesStatus =
        statusFilter === "all" || p.healthStatus === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [allProjects, searchQuery, statusFilter]);

  // Chart data for value comparison across projects (Top 8 by BAC)
  const comparisonChartData = useMemo(() => {
    if (!allProjects.length) return [];
    return [...allProjects]
      .sort((a, b) => b.budgetAtCompletion - a.budgetAtCompletion)
      .slice(0, 8)
      .map((p) => ({
        name:
          p.projectName.length > 15
            ? `${p.projectName.substring(0, 15)}...`
            : p.projectName,
        Planned: p.plannedValue,
        Earned: p.earnedValue,
        Actual: p.actualCost,
      }));
  }, [allProjects]);

  // Chart data for health status donut
  const healthDonutData = useMemo(() => {
    if (!portfolioSummary) return [];
    const { healthy, costOverrun, scheduleDelay, critical } =
      portfolioSummary.healthCounts;
    return [
      { name: "Healthy", value: healthy, color: HEALTH_COLORS.HEALTHY },
      {
        name: "Cost Overrun",
        value: costOverrun,
        color: HEALTH_COLORS.COST_OVERRUN,
      },
      {
        name: "Schedule Delay",
        value: scheduleDelay,
        color: HEALTH_COLORS.SCHEDULE_DELAY,
      },
      { name: "Critical", value: critical, color: HEALTH_COLORS.CRITICAL },
    ].filter((item) => item.value > 0);
  }, [portfolioSummary]);

  // Indices chart data (CPI vs SPI)
  const indicesChartData = useMemo(() => {
    if (!allProjects.length) return [];
    return allProjects.slice(0, 10).map((p) => ({
      name:
        p.projectName.length > 12
          ? `${p.projectName.substring(0, 12)}...`
          : p.projectName,
      CPI: p.costPerformanceIndex,
      SPI: p.schedulePerformanceIndex,
    }));
  }, [allProjects]);

  const isDetailView = Boolean(selectedProjectId && projectMetrics);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#1A1A1A] pb-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] tracking-[0.2em] font-bold text-[#A68B5B] uppercase">
              Performance & Financial Analytics
            </span>
            {isDetailView && (
              <span className="text-[#4A5568] text-xs">
                / Single Project View
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight flex items-center gap-3">
            <Activity className="h-7 w-7 text-[#A68B5B]" />
            Earned Value Management (EVM)
          </h1>
          <p className="text-sm text-[#888] mt-1 max-w-3xl">
            Real-time project cost and schedule efficiency analysis, performance
            indices (CPI & SPI), and forecasting estimates (EAC, VAC, TCPI).
          </p>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-3">
          {isDetailView ? (
            <button
              onClick={() => setSelectedProjectId(null)}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-[#A68B5B] bg-[#1A1A1A] hover:bg-[#252525] border border-[#2A2A2A] rounded transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Portfolio
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <select
                value={selectedProjectId || ""}
                onChange={(e) => setSelectedProjectId(e.target.value || null)}
                className="bg-[#0D0D0D] border border-[#222] text-xs text-white px-3 py-2 rounded focus:outline-none focus:border-[#A68B5B]"
              >
                <option value="">-- Drill down to a Project --</option>
                {allProjects.map((p) => (
                  <option key={p.projectId} value={p.projectId}>
                    {p.projectName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            onClick={() => {
              portfolioQuery.refetch();
              if (selectedProjectId) projectQuery.refetch();
            }}
            disabled={portfolioQuery.isFetching || projectQuery.isFetching}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-[#151515] hover:bg-[#1F1F1F] border border-[#262626] rounded transition-colors disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                portfolioQuery.isFetching || projectQuery.isFetching
                  ? "animate-spin text-[#A68B5B]"
                  : "text-[#888]"
              }`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Loading State */}
      {(portfolioQuery.isLoading ||
        (selectedProjectId && projectQuery.isLoading)) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 bg-[#111] border border-[#1A1A1A] rounded p-5"
            />
          ))}
        </div>
      )}

      {/* Single Project Detail View */}
      {isDetailView && projectMetrics && (
        <div className="space-y-6">
          {/* Project Header Banner */}
          <div className="bg-[#0D0D0D] border border-[#1F1F1F] rounded-lg p-6 relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#A68B5B] to-transparent" />
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-[10px] tracking-widest text-[#A68B5B] uppercase font-bold">
                  Project Performance Analysis
                </span>
                <h2 className="text-xl font-bold text-white mt-0.5">
                  {projectMetrics.projectName}
                </h2>
                <div className="flex items-center gap-4 mt-2 text-xs text-[#888]">
                  <span>
                    Planned Progress:{" "}
                    <strong className="text-white">
                      {projectMetrics.plannedProgressPercentage}%
                    </strong>
                  </span>
                  <span>•</span>
                  <span>
                    Actual Progress:{" "}
                    <strong className="text-white">
                      {projectMetrics.actualProgressPercentage}%
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span
                  className="px-3 py-1 text-xs font-bold uppercase rounded border"
                  style={{
                    backgroundColor: `${HEALTH_COLORS[projectMetrics.healthStatus]}15`,
                    borderColor: `${HEALTH_COLORS[projectMetrics.healthStatus]}40`,
                    color: HEALTH_COLORS[projectMetrics.healthStatus],
                  }}
                >
                  {HEALTH_LABELS[projectMetrics.healthStatus]}
                </span>
                <Link
                  to={`/projects/${projectMetrics.projectId}`}
                  className="inline-flex items-center gap-1.5 text-xs text-[#A68B5B] hover:text-[#C5A86E] transition-colors"
                >
                  <span>Project Overview</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {/* Progress comparison visual bar */}
            <div className="mt-6 space-y-2 pt-4 border-t border-[#1A1A1A]">
              <div className="flex justify-between text-xs text-[#888]">
                <span>Progress Tracking (Actual vs Planned)</span>
                <span>
                  Variance:{" "}
                  <strong
                    className={
                      projectMetrics.actualProgressPercentage >=
                      projectMetrics.plannedProgressPercentage
                        ? "text-[#4A9079]"
                        : "text-[#9E534F]"
                    }
                  >
                    {projectMetrics.actualProgressPercentage -
                      projectMetrics.plannedProgressPercentage}
                    %
                  </strong>
                </span>
              </div>
              <div className="h-3 bg-[#161616] rounded-full overflow-hidden flex relative">
                <div
                  className="h-full bg-gradient-to-r from-[#6B8EC4] to-[#4A9079] rounded-full z-10 transition-all duration-500"
                  style={{
                    width: `${Math.min(projectMetrics.actualProgressPercentage, 100)}%`,
                  }}
                  title={`Actual: ${projectMetrics.actualProgressPercentage}%`}
                />
                <div
                  className="absolute top-0 bottom-0 w-1 bg-white z-20 shadow-md"
                  style={{
                    left: `${Math.min(projectMetrics.plannedProgressPercentage, 100)}%`,
                  }}
                  title={`Planned: ${projectMetrics.plannedProgressPercentage}%`}
                />
              </div>
              <div className="flex justify-between text-[10px] text-[#555]">
                <span>0%</span>
                <span className="flex items-center gap-1 text-[#6B8EC4]">
                  <span className="w-2 h-2 rounded-full bg-[#6B8EC4]" /> Actual:{" "}
                  {projectMetrics.actualProgressPercentage}%
                </span>
                <span className="flex items-center gap-1 text-white">
                  <span className="w-1.5 h-1.5 bg-white" /> Planned Target:{" "}
                  {projectMetrics.plannedProgressPercentage}%
                </span>
                <span>100%</span>
              </div>
            </div>
          </div>

          {/* Project EVM Key Metrics Scorecard */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* BAC */}
            <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
              <span className="text-[10px] tracking-widest text-[#888] uppercase font-bold">
                Budget at Completion (BAC)
              </span>
              <p className="text-2xl font-bold text-white mt-1">
                {formatCurrency(projectMetrics.budgetAtCompletion)}
              </p>
              <p className="text-xs text-[#555] mt-1">
                Baseline project budget
              </p>
            </div>

            {/* Planned Value */}
            <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
              <span className="text-[10px] tracking-widest text-[#6B8EC4] uppercase font-bold">
                Planned Value (PV)
              </span>
              <p className="text-2xl font-bold text-white mt-1">
                {formatCurrency(projectMetrics.plannedValue)}
              </p>
              <p className="text-xs text-[#555] mt-1">Scheduled work value</p>
            </div>

            {/* Earned Value */}
            <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
              <span className="text-[10px] tracking-widest text-[#4A9079] uppercase font-bold">
                Earned Value (EV)
              </span>
              <p className="text-2xl font-bold text-[#4A9079] mt-1">
                {formatCurrency(projectMetrics.earnedValue)}
              </p>
              <p className="text-xs text-[#555] mt-1">
                Value of work accomplished
              </p>
            </div>

            {/* Actual Cost */}
            <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
              <span className="text-[10px] tracking-widest text-[#C4786B] uppercase font-bold">
                Actual Cost (AC)
              </span>
              <p className="text-2xl font-bold text-white mt-1">
                {formatCurrency(projectMetrics.actualCost)}
              </p>
              <p className="text-xs text-[#555] mt-1">Total expenses spent</p>
            </div>

            {/* Cost Performance Index (CPI) */}
            <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
              <div className="flex items-center justify-between">
                <span className="text-[10px] tracking-widest text-[#888] uppercase font-bold">
                  Cost Efficiency (CPI)
                </span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    projectMetrics.costPerformanceIndex >= 1.0
                      ? "bg-[#4A9079]/20 text-[#4A9079]"
                      : "bg-[#9E534F]/20 text-[#9E534F]"
                  }`}
                >
                  {projectMetrics.costPerformanceIndex >= 1.0
                    ? "Under Budget"
                    : "Over Budget"}
                </span>
              </div>
              <p className="text-3xl font-bold text-white mt-1">
                {projectMetrics.costPerformanceIndex.toFixed(2)}
              </p>
              <p className="text-xs text-[#888] mt-1">
                Cost Variance:{" "}
                <strong
                  className={
                    projectMetrics.costVariance >= 0
                      ? "text-[#4A9079]"
                      : "text-[#9E534F]"
                  }
                >
                  {formatCurrency(projectMetrics.costVariance)}
                </strong>
              </p>
            </div>

            {/* Schedule Performance Index (SPI) */}
            <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
              <div className="flex items-center justify-between">
                <span className="text-[10px] tracking-widest text-[#888] uppercase font-bold">
                  Schedule Efficiency (SPI)
                </span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    projectMetrics.schedulePerformanceIndex >= 1.0
                      ? "bg-[#4A9079]/20 text-[#4A9079]"
                      : "bg-[#9E534F]/20 text-[#9E534F]"
                  }`}
                >
                  {projectMetrics.schedulePerformanceIndex >= 1.0
                    ? "Ahead"
                    : "Delayed"}
                </span>
              </div>
              <p className="text-3xl font-bold text-white mt-1">
                {projectMetrics.schedulePerformanceIndex.toFixed(2)}
              </p>
              <p className="text-xs text-[#888] mt-1">
                Schedule Variance:{" "}
                <strong
                  className={
                    projectMetrics.scheduleVariance >= 0
                      ? "text-[#4A9079]"
                      : "text-[#9E534F]"
                  }
                >
                  {formatCurrency(projectMetrics.scheduleVariance)}
                </strong>
              </p>
            </div>

            {/* Estimate at Completion (EAC) */}
            <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
              <span className="text-[10px] tracking-widest text-[#A68B5B] uppercase font-bold">
                Forecasted Cost (EAC)
              </span>
              <p className="text-2xl font-bold text-white mt-1">
                {formatCurrency(projectMetrics.estimateAtCompletion)}
              </p>
              <p className="text-xs text-[#888] mt-1">
                Variance at Comp:{" "}
                <strong
                  className={
                    projectMetrics.varianceAtCompletion >= 0
                      ? "text-[#4A9079]"
                      : "text-[#9E534F]"
                  }
                >
                  {formatCurrency(projectMetrics.varianceAtCompletion)}
                </strong>
              </p>
            </div>

            {/* To-Complete Performance Index (TCPI) */}
            <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
              <span className="text-[10px] tracking-widest text-[#888] uppercase font-bold">
                Required Efficiency (TCPI)
              </span>
              <p className="text-2xl font-bold text-white mt-1">
                {projectMetrics.toCompletePerformanceIndex.toFixed(2)}
              </p>
              <p className="text-xs text-[#555] mt-1">
                CPI required to meet BAC
              </p>
            </div>
          </div>

          {/* AI Insights & Interpretations */}
          <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-6 rounded relative">
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="h-4 w-4 text-[#A68B5B]" />
              <h3 className="text-sm font-semibold text-white">
                Pillar AI EVM Diagnostic & Recommendations
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[#AAA]">
              <div className="p-3 bg-[#111] border border-[#1F1F1F] rounded space-y-1">
                <span className="font-semibold text-white block">
                  Cost Analysis (CPI:{" "}
                  {projectMetrics.costPerformanceIndex.toFixed(2)})
                </span>
                {projectMetrics.costPerformanceIndex >= 1.0 ? (
                  <p className="text-[#4A9079]">
                    Project is operating efficiently under budget. Every $1.00
                    spent is generating $
                    {projectMetrics.costPerformanceIndex.toFixed(2)} in earned
                    construction value.
                  </p>
                ) : (
                  <p className="text-[#C4786B]">
                    Cost overrun detected. Every $1.00 spent is generating only
                    ${projectMetrics.costPerformanceIndex.toFixed(2)} in value.
                    Projected final overrun is{" "}
                    {formatCurrency(
                      Math.abs(projectMetrics.varianceAtCompletion),
                    )}
                    .
                  </p>
                )}
              </div>

              <div className="p-3 bg-[#111] border border-[#1F1F1F] rounded space-y-1">
                <span className="font-semibold text-white block">
                  Schedule Velocity (SPI:{" "}
                  {projectMetrics.schedulePerformanceIndex.toFixed(2)})
                </span>
                {projectMetrics.schedulePerformanceIndex >= 1.0 ? (
                  <p className="text-[#4A9079]">
                    Schedule progress is on or ahead of planned baseline.
                    Current task completion pace satisfies the target
                    milestones.
                  </p>
                ) : (
                  <p className="text-[#6B8EC4]">
                    Schedule slippage detected. The project is progressing at{" "}
                    {(projectMetrics.schedulePerformanceIndex * 100).toFixed(0)}
                    % of the planned schedule velocity.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Portfolio Overview Mode */}
      {!isDetailView && portfolioSummary && (
        <div className="space-y-6">
          {/* Portfolio KPI Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Total BAC */}
            <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
              <span className="text-[10px] tracking-widest text-[#888] uppercase font-bold">
                Portfolio BAC
              </span>
              <p className="text-2xl font-bold text-white mt-1">
                {formatCurrency(portfolioSummary.totalBudgetAtCompletion)}
              </p>
              <p className="text-xs text-[#555] mt-1">
                Across {portfolioSummary.totalProjectsCount} active projects
              </p>
            </div>

            {/* Total Earned Value */}
            <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
              <span className="text-[10px] tracking-widest text-[#4A9079] uppercase font-bold">
                Total Earned Value (EV)
              </span>
              <p className="text-2xl font-bold text-[#4A9079] mt-1">
                {formatCurrency(portfolioSummary.totalEarnedValue)}
              </p>
              <p className="text-xs text-[#555] mt-1">
                Total physical value generated
              </p>
            </div>

            {/* Total Actual Cost */}
            <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
              <span className="text-[10px] tracking-widest text-[#C4786B] uppercase font-bold">
                Total Actual Cost (AC)
              </span>
              <p className="text-2xl font-bold text-white mt-1">
                {formatCurrency(portfolioSummary.totalActualCost)}
              </p>
              <p className="text-xs text-[#555] mt-1">
                Total portfolio expenditures
              </p>
            </div>

            {/* Overall Efficiency Indices */}
            <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
              <span className="text-[10px] tracking-widest text-[#A68B5B] uppercase font-bold">
                Portfolio CPI / SPI
              </span>
              <div className="flex items-baseline gap-3 mt-1">
                <span className="text-2xl font-bold text-white">
                  {portfolioSummary.overallCPI.toFixed(2)}{" "}
                  <span className="text-xs text-[#888] font-normal">CPI</span>
                </span>
                <span className="text-2xl font-bold text-white">
                  {portfolioSummary.overallSPI.toFixed(2)}{" "}
                  <span className="text-xs text-[#888] font-normal">SPI</span>
                </span>
              </div>
              <p className="text-xs text-[#555] mt-1">
                Target baseline is 1.00
              </p>
            </div>
          </div>

          {/* Visual Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Value Comparison Bar Chart (2 cols) */}
            <div className="lg:col-span-2 bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Planned vs Earned vs Actual Cost by Project
                  </h3>
                  <p className="text-xs text-[#666]">
                    Top projects ranked by total budget baseline (BAC)
                  </p>
                </div>
                <BarChart3 className="h-4 w-4 text-[#A68B5B]" />
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={comparisonChartData}
                    margin={{ top: 10, right: 10, left: 0, bottom: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#1A1A1A" />
                    <XAxis
                      dataKey="name"
                      stroke="#555"
                      fontSize={10}
                      tickLine={false}
                    />
                    <YAxis
                      stroke="#555"
                      fontSize={10}
                      tickLine={false}
                      tickFormatter={(val) => `$${(val / 1000).toFixed(0)}k`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#111",
                        borderColor: "#222",
                        borderRadius: "4px",
                        fontSize: "11px",
                        color: "#fff",
                      }}
                      formatter={(val: unknown) => [
                        formatCurrency(Number(val) || 0),
                        "",
                      ]}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: "11px", paddingTop: "10px" }}
                    />
                    <Bar
                      dataKey="Planned"
                      fill="#6B8EC4"
                      radius={[2, 2, 0, 0]}
                    />
                    <Bar
                      dataKey="Earned"
                      fill="#4A9079"
                      radius={[2, 2, 0, 0]}
                    />
                    <Bar
                      dataKey="Actual"
                      fill="#C4786B"
                      radius={[2, 2, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Health Distribution Donut Chart (1 col) */}
            <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-white">
                    Portfolio Health Breakdown
                  </h3>
                  <PieChartIcon className="h-4 w-4 text-[#A68B5B]" />
                </div>
                <p className="text-xs text-[#666]">
                  Status classifications based on CPI & SPI thresholds
                </p>
              </div>

              <div className="h-48 w-full my-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={healthDonutData}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={75}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {healthDonutData.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={entry.color}
                          stroke="#0D0D0D"
                          strokeWidth={2}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#111",
                        borderColor: "#222",
                        borderRadius: "4px",
                        fontSize: "11px",
                        color: "#fff",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-[#1A1A1A]">
                {Object.entries(HEALTH_LABELS).map(([key, label]) => {
                  const count =
                    key === "HEALTHY"
                      ? portfolioSummary.healthCounts.healthy
                      : key === "COST_OVERRUN"
                        ? portfolioSummary.healthCounts.costOverrun
                        : key === "SCHEDULE_DELAY"
                          ? portfolioSummary.healthCounts.scheduleDelay
                          : portfolioSummary.healthCounts.critical;
                  return (
                    <div
                      key={key}
                      className="flex items-center gap-1.5 text-[#888]"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{
                          backgroundColor:
                            HEALTH_COLORS[key as EVMHealthStatus],
                        }}
                      />
                      <span>
                        {label}: <strong className="text-white">{count}</strong>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Performance Indices Bar Chart */}
          <div className="bg-[#0D0D0D] border border-[#1A1A1A] p-5 rounded">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Cost (CPI) & Schedule (SPI) Performance Indices
                </h3>
                <p className="text-xs text-[#666]">
                  Values &gt; 1.0 indicate under budget or ahead of schedule;
                  &lt; 1.0 indicates cost/schedule overrun
                </p>
              </div>
              <TrendingUp className="h-4 w-4 text-[#A68B5B]" />
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={indicesChartData}
                  margin={{ top: 10, right: 10, left: 0, bottom: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1A1A1A" />
                  <XAxis
                    dataKey="name"
                    stroke="#555"
                    fontSize={10}
                    tickLine={false}
                  />
                  <YAxis
                    stroke="#555"
                    fontSize={10}
                    domain={[0, 2]}
                    tickLine={false}
                  />
                  <ReferenceLine
                    y={1.0}
                    stroke="#A68B5B"
                    strokeDasharray="4 4"
                    label={{
                      value: "Target 1.0",
                      fill: "#A68B5B",
                      fontSize: 10,
                    }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#111",
                      borderColor: "#222",
                      borderRadius: "4px",
                      fontSize: "11px",
                      color: "#fff",
                    }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: "11px", paddingTop: "10px" }}
                  />
                  <Bar dataKey="CPI" fill="#A68B5B" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="SPI" fill="#6B8EC4" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Projects EVM Performance Table */}
          <div className="bg-[#0D0D0D] border border-[#1A1A1A] rounded overflow-hidden">
            {/* Table Filters Toolbar */}
            <div className="p-4 border-b border-[#1A1A1A] flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="relative w-full sm:w-72">
                <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#555]" />
                <input
                  type="text"
                  placeholder="Search projects..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-[#111] border border-[#222] pl-9 pr-3 py-1.5 text-xs text-white rounded focus:outline-none focus:border-[#A68B5B]"
                />
              </div>

              {/* Status Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto">
                {[
                  "all",
                  "HEALTHY",
                  "COST_OVERRUN",
                  "SCHEDULE_DELAY",
                  "CRITICAL",
                ].map((status) => (
                  <button
                    key={status}
                    onClick={() => setStatusFilter(status)}
                    className={`px-2.5 py-1 text-[10px] font-bold uppercase rounded tracking-wider transition-colors ${
                      statusFilter === status
                        ? "bg-[#A68B5B] text-black"
                        : "bg-[#141414] text-[#888] hover:text-white border border-[#222]"
                    }`}
                  >
                    {status === "all"
                      ? "All"
                      : HEALTH_LABELS[status as EVMHealthStatus]}
                  </button>
                ))}
              </div>
            </div>

            {/* Table Data */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#1A1A1A] bg-[#0A0A0A] text-[#666] font-bold tracking-wider uppercase text-[10px]">
                    <th className="py-3 px-4">Project</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Progress (Act/Plan)</th>
                    <th className="py-3 px-4 text-right">BAC</th>
                    <th className="py-3 px-4 text-right">Earned Val</th>
                    <th className="py-3 px-4 text-right">Actual Cost</th>
                    <th className="py-3 px-4 text-right">CPI</th>
                    <th className="py-3 px-4 text-right">SPI</th>
                    <th className="py-3 px-4 text-right">EAC Forecast</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#151515]">
                  {filteredProjects.length === 0 ? (
                    <tr>
                      <td
                        colSpan={10}
                        className="text-center py-10 text-[#666]"
                      >
                        No projects found matching the filter criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredProjects.map((p) => (
                      <tr
                        key={p.projectId}
                        className="hover:bg-[#111] transition-colors group cursor-pointer"
                        onClick={() => setSelectedProjectId(p.projectId)}
                      >
                        <td className="py-3 px-4 font-semibold text-white group-hover:text-[#A68B5B] transition-colors">
                          {p.projectName}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className="px-2 py-0.5 text-[9px] font-bold uppercase rounded border"
                            style={{
                              backgroundColor: `${HEALTH_COLORS[p.healthStatus]}15`,
                              borderColor: `${HEALTH_COLORS[p.healthStatus]}40`,
                              color: HEALTH_COLORS[p.healthStatus],
                            }}
                          >
                            {HEALTH_LABELS[p.healthStatus]}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <div className="w-16 h-1.5 bg-[#1A1A1A] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#4A9079] rounded-full"
                                style={{
                                  width: `${Math.min(p.actualProgressPercentage, 100)}%`,
                                }}
                              />
                            </div>
                            <span className="text-[10px] text-[#888]">
                              {p.actualProgressPercentage}% /{" "}
                              {p.plannedProgressPercentage}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right text-[#AAA]">
                          {formatCurrency(p.budgetAtCompletion)}
                        </td>
                        <td className="py-3 px-4 text-right font-medium text-[#4A9079]">
                          {formatCurrency(p.earnedValue)}
                        </td>
                        <td className="py-3 px-4 text-right text-white">
                          {formatCurrency(p.actualCost)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span
                            className={`font-bold ${
                              p.costPerformanceIndex >= 1.0
                                ? "text-[#4A9079]"
                                : "text-[#9E534F]"
                            }`}
                          >
                            {p.costPerformanceIndex.toFixed(2)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span
                            className={`font-bold ${
                              p.schedulePerformanceIndex >= 1.0
                                ? "text-[#4A9079]"
                                : "text-[#9E534F]"
                            }`}
                          >
                            {p.schedulePerformanceIndex.toFixed(2)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right text-white">
                          {formatCurrency(p.estimateAtCompletion)}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedProjectId(p.projectId);
                            }}
                            className="text-[#A68B5B] hover:text-[#C5A86E] text-xs font-semibold inline-flex items-center gap-0.5"
                          >
                            <span>Inspect</span>
                            <ChevronRight className="h-3 w-3" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
