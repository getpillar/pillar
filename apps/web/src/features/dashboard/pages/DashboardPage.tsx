import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useState, useEffect } from "react";
import type { LucideIcon } from "lucide-react";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import {
  FolderKanban,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  Clock,
  AlertTriangle,
  BarChart3,
  DollarSign,
  Activity,
  FileQuestion,
  ShieldAlert,
} from "lucide-react";
import { analyticsApi } from "@/lib/api";
import { formatCurrency } from "@pillar/shared";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";

// Animated counter hook
function useAnimatedCounter(end: number, duration: number = 1200) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (end === 0) return;
    let startTime: number;
    let animationFrame: number;

    const animate = (timestamp: number) => {
      if (!startTime) startTime = timestamp;
      const progress = Math.min((timestamp - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setCount(Math.floor(eased * end));
      if (progress < 1) {
        animationFrame = requestAnimationFrame(animate);
      }
    };

    animationFrame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationFrame);
  }, [end, duration]);

  return count;
}

// Premium Circular Progress Ring for Health Index
function HealthRing({ score }: { score: number }) {
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const animatedScore = useAnimatedCounter(score, 1500);
  const offset = circumference - (animatedScore / 100) * circumference;

  const getStatusColor = (val: number) => {
    if (val >= 80)
      return {
        stroke: "#4A9079",
        bg: "bg-[#4A9079]/10",
        text: "text-[#4A9079]",
      };
    if (val >= 60)
      return {
        stroke: "#A68B5B",
        bg: "bg-[#A68B5B]/10",
        text: "text-[#A68B5B]",
      };
    return { stroke: "#9E534F", bg: "bg-[#9E534F]/10", text: "text-[#9E534F]" };
  };

  const colors = getStatusColor(score);

  return (
    <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
      <svg className="w-14 h-14 transform -rotate-90">
        {/* Background track circle */}
        <circle
          cx="28"
          cy="28"
          r={radius}
          stroke="#1A1A1A"
          strokeWidth="3"
          fill="transparent"
        />
        {/* Animated colored ring */}
        <circle
          cx="28"
          cy="28"
          r={radius}
          stroke={colors.stroke}
          strokeWidth="3"
          fill="transparent"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-300 ease-out"
          strokeLinecap="round"
        />
      </svg>
      <span
        className={`absolute text-sm font-semibold tracking-tight ${colors.text}`}
      >
        {animatedScore}
      </span>
    </div>
  );
}

// Metric Card Component - Elevated design with glass details
function MetricCard({
  label,
  value,
  change,
  changeType,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  change?: string;
  changeType?: "positive" | "negative" | "neutral";
  icon: LucideIcon;
}) {
  const numericValue = typeof value === "number" ? value : 0;
  const animatedCount = useAnimatedCounter(numericValue);
  const animatedValue = typeof value === "number" ? animatedCount : value;

  return (
    <div className="bg-[#0A0A0A] border border-[#1A1A1A] hover:border-[#A68B5B]/30 hover:bg-[#111111]/40 hover:-translate-y-0.5 transition-all duration-300 p-6 flex flex-col justify-between group relative overflow-hidden rounded">
      {/* Decorative hover gradient overlay */}
      <div className="absolute inset-0 bg-gradient-to-br from-white/[0.01] to-transparent pointer-events-none" />

      <div className="flex items-start justify-between mb-4 relative z-10">
        <div className="w-9 h-9 border border-[#2A2A2A] flex items-center justify-center text-[#4A5568] group-hover:text-[#A68B5B] group-hover:border-[#A68B5B]/30 transition-all duration-300 bg-[#121212] rounded">
          <Icon className="w-4 h-4" strokeWidth={1.5} />
        </div>
        {change && (
          <div
            className={`flex items-center gap-1 text-[11px] font-medium tracking-wide uppercase px-2 py-0.5 rounded-full ${
              changeType === "positive"
                ? "bg-[#4A9079]/10 text-[#4A9079]"
                : changeType === "negative"
                  ? "bg-[#9E534F]/10 text-[#9E534F]"
                  : "bg-zinc-800/40 text-[#718096]"
            }`}
          >
            {changeType === "positive" ? (
              <TrendingUp className="w-3 h-3" />
            ) : changeType === "negative" ? (
              <TrendingDown className="w-3 h-3" />
            ) : null}
            {change}
          </div>
        )}
      </div>

      <div className="relative z-10">
        <div className="text-2xl font-semibold text-white tracking-tight mb-1">
          {typeof value === "string" ? value : animatedValue}
        </div>
        <div className="text-[10px] tracking-[0.15em] text-[#555] uppercase font-bold group-hover:text-zinc-400 transition-colors">
          {label}
        </div>
      </div>
    </div>
  );
}

// Project Row Component
interface ProjectRowItem {
  id: string;
  name: string;
  client?: string;
  budget?: number;
  status: string;
}
function ProjectRow({ project }: { project: ProjectRowItem }) {
  const statusColors: Record<
    string,
    { dot: string; text: string; bg: string }
  > = {
    active: {
      dot: "bg-[#A68B5B]",
      text: "text-[#A68B5B]",
      bg: "bg-[#A68B5B]/10",
    },
    planning: {
      dot: "bg-[#718096]",
      text: "text-[#718096]",
      bg: "bg-[#718096]/10",
    },
    completed: {
      dot: "bg-[#4A9079]",
      text: "text-[#4A9079]",
      bg: "bg-[#4A9079]/10",
    },
    on_hold: {
      dot: "bg-[#9E534F]",
      text: "text-[#D4796E]",
      bg: "bg-[#9E534F]/10",
    },
  };

  const style = statusColors[project.status] || statusColors.active;

  return (
    <Link
      to={`/projects/${project.id}`}
      className="flex items-center justify-between py-4 border-b border-[#1A1A1A] last:border-0 group hover:bg-[#111111]/[0.01] transition-colors duration-300 -mx-6 px-6"
    >
      <div className="flex items-center gap-4">
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase ${style.bg} ${style.text} flex items-center gap-1.5`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
          {project.status.replace("_", " ")}
        </span>
        <div>
          <p className="text-white font-medium text-sm group-hover:text-[#A68B5B] transition-colors duration-300">
            {project.name}
          </p>
          <p className="text-xs text-[#4A5568] mt-0.5">
            {project.client || "—"}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-8">
        <div className="text-right">
          <p className="text-sm font-medium text-white">
            {formatCurrency(project.budget || 0)}
          </p>
          <p className="text-[10px] tracking-widest text-[#4A5568] uppercase font-bold">
            Budget
          </p>
        </div>
        <ArrowUpRight className="w-4 h-4 text-[#3A3A3A] group-hover:text-[#A68B5B] transition-colors duration-300" />
      </div>
    </Link>
  );
}

// Activity Item Component
interface ActivityItem {
  id: number | string;
  description: string;
  time: string;
  amount?: number;
  projectName?: string;
}
function ActivityItem({ activity }: { activity: ActivityItem }) {
  return (
    <div className="flex items-start gap-4 py-3 border-b border-[#1A1A1A] last:border-0 hover:bg-[#111111]/[0.005] transition-colors duration-200">
      <div className="w-8 h-8 border border-[#2A2A2A] flex items-center justify-center text-[#4A5568] bg-[#121212] shrink-0 rounded">
        <Clock className="w-3.5 h-3.5" strokeWidth={1.5} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-[#E1E1E1] truncate">
          {activity.description}
        </p>
        <p className="text-xs text-[#4A5568] mt-1">
          {activity.projectName ? (
            <span className="text-zinc-500 font-medium">
              {activity.projectName} •{" "}
            </span>
          ) : (
            ""
          )}
          {activity.time}
        </p>
      </div>
      {activity.amount !== undefined && (
        <div className="text-sm font-semibold text-white shrink-0 font-mono">
          {formatCurrency(activity.amount)}
        </div>
      )}
    </div>
  );
}

// Custom Tooltip for Recharts
const CustomTooltip = ({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name: string; value: number }[];
  label?: string;
}) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-[#0A0A0A]/95 backdrop-blur-md border border-[#222] p-4 shadow-2xl rounded text-xs">
        <p className="text-[#A68B5B] font-semibold mb-2.5 uppercase tracking-widest text-[10px]">
          {label}
        </p>
        {payload.map(
          (entry: { name: string; value: number }, index: number) => (
            <div
              key={index}
              className="flex items-center gap-6 justify-between mb-1.5 last:mb-0"
            >
              <span className="text-[#888888] font-medium">{entry.name}:</span>
              <span className="text-white font-semibold font-mono">
                {formatCurrency(entry.value)}
              </span>
            </div>
          ),
        )}
      </div>
    );
  }
  return null;
};

export function DashboardPage() {
  const { data: analyticsData, isLoading } = useQuery({
    queryKey: ["analytics-summary"],
    queryFn: () => analyticsApi.getSummary(),
  });

  const data = analyticsData?.data?.data;

  // Derive charts and stats
  const projects = data?.projectBreakdown || [];
  const overview = data?.overview || {
    totalProjects: 0,
    activeProjects: 0,
    totalBudget: 0,
    totalActual: 0,
    overallUtilization: 0,
  };
  const recentExpenses = data?.recentExpenses || [];
  const budgetByCategory = data?.budgetByCategory || [];

  // Mock alerts for now
  const alerts = [
    {
      id: 1,
      type: "warning",
      message: "Safety Compliance Expiring",
      project: "General Portfolio",
    },
    {
      id: 2,
      type: "info",
      message: "New submittal requires review",
      project: "Meridian Tower",
    },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-8">
      {/* Header & Health Score */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6 pb-6 border-b border-[#1A1A1A]">
        <div>
          <p className="text-xs tracking-[0.2em] text-[#A68B5B] uppercase mb-2 font-bold">
            Command Center
          </p>
          <h1 className="text-3xl font-semibold text-white tracking-tight">
            Portfolio Overview
          </h1>
        </div>

        {/* Portfolio Health Indicator */}
        {overview.portfolioHealth !== undefined && (
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-4 flex items-center gap-4 shadow-2xl rounded relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#A68B5B]/30 to-transparent" />
            <HealthRing score={overview.portfolioHealth} />
            <div>
              <p className="text-sm font-semibold text-white tracking-tight">
                Portfolio Health
              </p>
              <p className="text-xs text-[#555] mt-0.5">
                System aggregated score
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Unified Metrics Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-32 bg-[#0A0A0A] border border-[#1A1A1A] animate-pulse rounded"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          <MetricCard
            icon={FolderKanban}
            label="Total Projects"
            value={overview.totalProjects}
            change={
              overview.activeProjects > 0
                ? `${overview.activeProjects} active`
                : undefined
            }
            changeType="neutral"
          />
          <MetricCard
            icon={DollarSign}
            label="Total Budget"
            value={formatCurrency(overview.totalBudget)}
          />
          <MetricCard
            icon={BarChart3}
            label="Overall Utilization"
            value={`${overview.overallUtilization}%`}
            change={overview.overallUtilization > 90 ? "High" : "Optimal"}
            changeType={
              overview.overallUtilization > 90 ? "negative" : "positive"
            }
          />
          <MetricCard
            icon={Activity}
            label="Overdue Tasks"
            value={overview.overdueTasks || 0}
            change={`${overview.activeTasks || 0} total`}
            changeType={overview.overdueTasks > 0 ? "negative" : "positive"}
          />
          <MetricCard
            icon={FileQuestion}
            label="Open RFIs"
            value={overview.openRfis || 0}
            change="Action required"
            changeType={overview.openRfis > 0 ? "negative" : "neutral"}
          />
          <MetricCard
            icon={ShieldAlert}
            label="Safety Incidents"
            value={overview.openIncidents || 0}
            change="Unresolved"
            changeType={overview.openIncidents > 0 ? "negative" : "neutral"}
          />
        </div>
      )}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Projects List - Large Card */}
        <div className="col-span-1 lg:col-span-8 bg-[#0A0A0A] border border-[#1A1A1A] p-6 rounded relative overflow-hidden">
          <div className="absolute top-0 left-0 h-full w-[2px] bg-[#A68B5B]/30" />
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-base font-semibold text-white tracking-tight">
                Active Projects
              </h2>
              <p className="text-xs text-[#4A5568] mt-1">
                Real-time portfolio status and metrics
              </p>
            </div>
            <Link
              to="/projects"
              className="text-[10px] tracking-[0.1em] text-[#A68B5B] hover:text-white transition-colors uppercase font-bold"
            >
              View All
            </Link>
          </div>

          {isLoading ? (
            <TableSkeleton columns={3} rows={5} />
          ) : projects.length > 0 ? (
            <div className="divide-y divide-[#121212]">
              {projects
                .slice(0, 5)
                .map(
                  (project: {
                    id: string;
                    name: string;
                    status: string;
                    totalBudget: number;
                    spent: number;
                    completion: number;
                    createdAt: string;
                  }) => (
                    <ProjectRow key={project.id} project={project} />
                  ),
                )}
            </div>
          ) : (
            <div className="py-16 text-center">
              <p className="text-[#4A5568] mb-4">No projects yet</p>
              <Link
                to="/projects?create=true"
                className="inline-flex px-4 py-2 border border-[#A68B5B] text-[#A68B5B] text-xs font-semibold uppercase tracking-wider hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-colors"
              >
                Create your first project
              </Link>
            </div>
          )}
        </div>

        {/* Right Column */}
        <div className="col-span-1 lg:col-span-4 flex flex-col gap-6">
          {/* Alerts Card */}
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-6 rounded relative overflow-hidden">
            <div className="flex items-center gap-2 mb-6">
              <AlertTriangle
                className="w-4 h-4 text-[#A68B5B]"
                strokeWidth={1.5}
              />
              <h3 className="text-sm font-semibold text-white tracking-tight">
                System Alerts
              </h3>
            </div>
            <div className="space-y-4">
              {alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="py-3 border-b border-[#1A1A1A] last:border-0 hover:bg-[#111111]/[0.005] transition-colors px-2 rounded"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${alert.type === "warning" ? "bg-[#9E534F]" : "bg-[#718096]"}`}
                    />
                    <p className="text-sm text-[#E1E1E1] font-medium">
                      {alert.message}
                    </p>
                  </div>
                  <p className="text-xs text-[#4A5568] mt-1.5 ml-3.5 font-semibold uppercase tracking-wider text-[10px]">
                    {alert.project}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Activity Card */}
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-6 rounded relative overflow-hidden flex-1">
            <h3 className="text-sm font-semibold text-white tracking-tight mb-4">
              Recent Expenses
            </h3>
            {isLoading ? (
              <TableSkeleton columns={1} rows={4} />
            ) : recentExpenses.length > 0 ? (
              <div className="max-h-[280px] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-zinc-800 scrollbar-track-transparent">
                {recentExpenses.map(
                  (expense: {
                    id: string;
                    vendor?: string;
                    category?: string;
                    date: string;
                    projectName: string;
                    amount: number;
                  }) => (
                    <ActivityItem
                      key={expense.id}
                      activity={{
                        id: expense.id,
                        description:
                          expense.vendor || expense.category || "Unknown",
                        time: expense.date,
                        projectName: expense.projectName,
                        amount: expense.amount,
                      }}
                    />
                  ),
                )}
              </div>
            ) : (
              <div className="py-8 text-center text-[#4A5568] text-sm">
                No recent expenses found.
              </div>
            )}
          </div>
        </div>

        {/* Analytics Card - Full Width */}
        <div className="col-span-1 lg:col-span-12 bg-[#0A0A0A] border border-[#1A1A1A] p-6 rounded relative overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
            <div className="flex items-center gap-3">
              <BarChart3 className="w-5 h-5 text-[#4A5568]" strokeWidth={1.5} />
              <div>
                <h3 className="text-sm font-semibold text-white tracking-tight">
                  Budget by Category
                </h3>
                <p className="text-xs text-[#4A5568] mt-0.5">
                  Comparison of estimated vs actual costs by construction
                  category
                </p>
              </div>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#4A5568] font-medium tracking-wide">
              <span className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 bg-[#A68B5B] rounded-sm" />
                Actual
              </span>
              <span className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 bg-[#2A2A2A] rounded-sm" />
                Estimated
              </span>
            </div>
          </div>

          <div className="h-72 w-full">
            {isLoading ? (
              <div className="h-full flex items-center justify-center text-[#4A5568]">
                Loading Chart Data...
              </div>
            ) : budgetByCategory.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={budgetByCategory}
                  margin={{ top: 10, right: 0, left: -20, bottom: 0 }}
                  barSize={24}
                  barGap={6}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#1C1C1C"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="category"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#4A5568", fontSize: 10, fontWeight: 500 }}
                    dy={12}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#4A5568", fontSize: 10, fontWeight: 500 }}
                    tickFormatter={(value) =>
                      `$${value >= 1000 ? (value / 1000).toFixed(0) + "k" : value}`
                    }
                    dx={-12}
                  />
                  <Tooltip
                    content={<CustomTooltip />}
                    cursor={{ fill: "rgba(255, 255, 255, 0.01)" }}
                  />
                  <Bar
                    dataKey="actual"
                    name="Actual Cost"
                    radius={[3, 3, 0, 0]}
                  >
                    {budgetByCategory.map(
                      (
                        entry: {
                          actual: number;
                          estimated: number;
                          category: string;
                        },
                        index: number,
                      ) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={
                            entry.actual > entry.estimated
                              ? "#9E534F"
                              : "#A68B5B"
                          }
                        />
                      ),
                    )}
                  </Bar>
                  <Bar
                    dataKey="estimated"
                    name="Estimated Cost"
                    fill="#2A2A2A"
                    radius={[3, 3, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-[#4A5568]">
                No budget data available to visualize.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
