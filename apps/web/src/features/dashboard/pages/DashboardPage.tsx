import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useState, useEffect } from "react";
import type { LucideIcon } from "lucide-react";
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
function useAnimatedCounter(end: number, duration: number = 1500) {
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

// Metric Card Component - Floating/Sunken Style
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
    <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-6 group hover:border-[#2A2A2A] transition-all duration-500">
      <div className="flex items-start justify-between mb-6">
        <div className="w-10 h-10 border border-[#2A2A2A] flex items-center justify-center text-[#4A5568] group-hover:text-[#A68B5B] group-hover:border-[#A68B5B]/30 transition-all duration-500">
          <Icon className="w-5 h-5" strokeWidth={1.5} />
        </div>
        {change && (
          <div
            className={`flex items-center gap-1 text-xs tracking-wide ${
              changeType === "positive"
                ? "text-[#4A9079]"
                : changeType === "negative"
                  ? "text-[#9E534F]"
                  : "text-[#4A5568]"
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
      <div className="text-3xl font-medium text-white tracking-tight mb-1">
        {typeof value === "string" ? value : animatedValue}
      </div>
      <div className="text-xs tracking-[0.15em] text-[#4A5568] uppercase">
        {label}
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
  const statusColors: Record<string, string> = {
    active: "bg-[#4A9079]",
    planning: "bg-[#A68B5B]",
    completed: "bg-[#4A5568]",
    on_hold: "bg-[#9E534F]",
  };

  return (
    <Link
      to={`/projects/${project.id}`}
      className="flex items-center justify-between py-4 border-b border-[#1A1A1A] last:border-0 group hover:bg-white/[0.01] transition-colors duration-300 -mx-6 px-6"
    >
      <div className="flex items-center gap-4">
        <div
          className={`w-1.5 h-1.5 rounded-full ${statusColors[project.status] || statusColors.active}`}
        />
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
          <p className="text-sm text-white">
            {formatCurrency(project.budget || 0)}
          </p>
          <p className="text-xs text-[#4A5568]">Budget</p>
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
    <div className="flex items-start gap-4 py-3 border-b border-[#1A1A1A] last:border-0">
      <div className="w-8 h-8 border border-[#2A2A2A] flex items-center justify-center text-[#4A5568] mt-0.5">
        <Clock className="w-4 h-4" strokeWidth={1.5} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-[#E1E1E1]">{activity.description}</p>
        <p className="text-xs text-[#4A5568] mt-1">
          {activity.projectName ? `${activity.projectName} • ` : ""}
          {activity.time}
        </p>
      </div>
      {activity.amount !== undefined && (
        <div className="text-sm font-medium text-white">
          {formatCurrency(activity.amount)}
        </div>
      )}
    </div>
  );
}

// Custom Tooltip for Recharts
const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-[#0A0A0A] border border-[#2A2A2A] p-3 shadow-xl">
        <p className="text-[#A68B5B] text-xs font-medium mb-2 uppercase tracking-wider">
          {label}
        </p>
        {payload.map((entry: any, index: number) => (
          <div
            key={index}
            className="flex items-center gap-4 justify-between mb-1 last:mb-0"
          >
            <span className="text-[#888888] text-sm">{entry.name}:</span>
            <span className="text-white font-medium text-sm">
              {formatCurrency(entry.value)}
            </span>
          </div>
        ))}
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

  // Mock alerts for now (until we build an alert system)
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
    <div className="max-w-7xl mx-auto">
      {/* Header & Health Score */}
      <div className="flex items-end justify-between mb-10">
        <div>
          <p className="text-xs tracking-[0.2em] text-[#A68B5B] uppercase mb-3">
            Command Center
          </p>
          <h1 className="text-3xl font-medium text-white tracking-tight">
            Portfolio Overview
          </h1>
        </div>
        
        {/* Portfolio Health Indicator */}
        {overview.portfolioHealth !== undefined && (
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-4 flex items-center gap-4 shadow-xl">
            <div className="w-12 h-12 rounded-full border-2 flex items-center justify-center font-medium text-lg" style={{ 
              borderColor: overview.portfolioHealth >= 80 ? "#4A9079" : overview.portfolioHealth >= 60 ? "#A68B5B" : "#9E534F",
              color: overview.portfolioHealth >= 80 ? "#4A9079" : overview.portfolioHealth >= 60 ? "#A68B5B" : "#9E534F"
            }}>
              {overview.portfolioHealth}
            </div>
            <div>
              <p className="text-white font-medium">Portfolio Health</p>
              <p className="text-xs text-[#8A8A8A]">System aggregated score</p>
            </div>
          </div>
        )}
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-4 gap-4 mb-4">
        <MetricCard
          icon={FolderKanban}
          label="Total Projects"
          value={overview.totalProjects}
          change={
            overview.activeProjects > 0
              ? `${overview.activeProjects} active`
              : ""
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
          change={`${overview.activeTasks || 0} total active`}
          changeType={overview.overdueTasks > 0 ? "negative" : "positive"}
        />
      </div>
      <div className="grid grid-cols-2 gap-4 mb-8">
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

      {/* Main Content Grid */}
      <div className="grid grid-cols-12 gap-6">
        {/* Projects List - Large Card */}
        <div className="col-span-8 bg-[#0A0A0A] border border-[#1A1A1A] p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-lg font-medium text-white">
                Active Projects
              </h2>
              <p className="text-xs text-[#4A5568] mt-1">
                Real-time portfolio status
              </p>
            </div>
            <Link
              to="/projects"
              className="text-xs tracking-[0.1em] text-[#A68B5B] hover:text-white transition-colors uppercase"
            >
              View All
            </Link>
          </div>

          {isLoading ? (
            <div className="py-12 text-center text-[#4A5568]">Loading...</div>
          ) : projects.length > 0 ? (
            <div>
              {projects.slice(0, 5).map((project: any) => (
                <ProjectRow key={project.id} project={project} />
              ))}
            </div>
          ) : (
            <div className="py-12 text-center">
              <p className="text-[#4A5568] mb-4">No projects yet</p>
              <Link
                to="/projects?create=true"
                className="text-[#A68B5B] text-sm hover:text-white transition-colors"
              >
                Create your first project →
              </Link>
            </div>
          )}
        </div>

        {/* Right Column */}
        <div className="col-span-4 space-y-6">
          {/* Alerts Card */}
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-6">
            <div className="flex items-center gap-2 mb-4">
              <AlertTriangle
                className="w-4 h-4 text-[#A68B5B]"
                strokeWidth={1.5}
              />
              <h3 className="text-sm font-medium text-white">Alerts</h3>
            </div>
            <div className="space-y-3">
              {alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="py-3 border-b border-[#1A1A1A] last:border-0"
                >
                  <p className="text-sm text-[#E1E1E1]">{alert.message}</p>
                  <p className="text-xs text-[#4A5568] mt-1">{alert.project}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Activity Card */}
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-6">
            <h3 className="text-sm font-medium text-white mb-4">
              Recent Expenses
            </h3>
            {isLoading ? (
              <div className="py-4 text-center text-[#4A5568] text-sm">
                Loading...
              </div>
            ) : recentExpenses.length > 0 ? (
              <div className="max-h-[300px] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-[#2A2A2A] scrollbar-track-transparent">
                {recentExpenses.map((expense: any) => (
                  <ActivityItem
                    key={expense.id}
                    activity={{
                      id: expense.id,
                      description: expense.vendor || expense.category,
                      time: expense.date,
                      projectName: expense.projectName,
                      amount: expense.amount,
                    }}
                  />
                ))}
              </div>
            ) : (
              <div className="py-4 text-[#4A5568] text-sm">
                No recent expenses found.
              </div>
            )}
          </div>
        </div>

        {/* Analytics Card - Full Width */}
        <div className="col-span-12 bg-[#0A0A0A] border border-[#1A1A1A] p-6">
          <div className="flex items-center justify-between mb-8">
            <div className="flex items-center gap-3">
              <BarChart3 className="w-5 h-5 text-[#4A5568]" strokeWidth={1.5} />
              <div>
                <h3 className="text-sm font-medium text-white">
                  Budget by Category
                </h3>
                <p className="text-xs text-[#4A5568]">
                  Estimated vs Actual costs
                </p>
              </div>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#4A5568]">
              <span className="flex items-center gap-2">
                <span className="w-2 h-2 bg-[#A68B5B]" />
                Actual
              </span>
              <span className="flex items-center gap-2">
                <span className="w-2 h-2 bg-[#2A2A2A]" />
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
                  margin={{ top: 0, right: 0, left: 0, bottom: 0 }}
                  barSize={32}
                  barGap={8}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#1A1A1A"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="category"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#4A5568", fontSize: 12 }}
                    dy={16}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#4A5568", fontSize: 12 }}
                    tickFormatter={(value) =>
                      `$${value >= 1000 ? (value / 1000).toFixed(0) + "k" : value}`
                    }
                    dx={-16}
                  />
                  <Tooltip
                    content={<CustomTooltip />}
                    cursor={{ fill: "#151515" }}
                  />
                  <Bar
                    dataKey="actual"
                    name="Actual Cost"
                    radius={[4, 4, 0, 0]}
                  >
                    {budgetByCategory.map((entry: any, index: number) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={
                          entry.actual > entry.estimated ? "#9E534F" : "#A68B5B"
                        }
                      />
                    ))}
                  </Bar>
                  <Bar
                    dataKey="estimated"
                    name="Estimated Cost"
                    fill="#2A2A2A"
                    radius={[4, 4, 0, 0]}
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
