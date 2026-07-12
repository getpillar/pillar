import { useQuery } from "@tanstack/react-query";
import { analyticsApi } from "@/lib/api";
import { projectKeys } from "@/lib/query-keys";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Activity, TrendingUp } from "lucide-react";

interface TaskVelocityCardProps {
  projectId: string;
}

interface VelocityData {
  week: string;
  completedTasks: number;
  estimatedHours: number;
  actualHours: number;
}

export function TaskVelocityCard({ projectId }: TaskVelocityCardProps) {
  const { data, isLoading, error } = useQuery({
    queryKey: projectKeys.taskVelocity(projectId!),
    queryFn: () => analyticsApi.getTaskVelocity(projectId),
    enabled: !!projectId,
  });

  const velocityData: VelocityData[] = data?.data?.data || [];

  // Calculate average velocity for the non-zero weeks to show a trend
  const activeWeeks = velocityData.filter((d) => d.completedTasks > 0);
  const avgVelocity =
    activeWeeks.length > 0
      ? Math.round(
          activeWeeks.reduce((acc, curr) => acc + curr.completedTasks, 0) /
            activeWeeks.length,
        )
      : 0;

  return (
    <div className="bg-[#111111] border border-[#1A1A1A] overflow-hidden col-span-full mt-8 rounded">
      <div className="px-6 py-5 border-b border-[#1A1A1A] flex justify-between items-center bg-[#0A0A0A]">
        <div className="flex items-center space-x-2">
          <Activity className="h-5 w-5 text-[#A68B5B]" />
          <h3 className="text-lg font-semibold text-white">
            Task Completion Velocity
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-[#718096] uppercase tracking-wider font-bold">
            12-Week Trend
          </span>
        </div>
      </div>

      <div className="p-6">
        {isLoading ? (
          <div className="flex justify-center items-center h-64">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#A68B5B] border-t-transparent" />
          </div>
        ) : error ? (
          <div className="flex justify-center items-center h-64 text-[#9E534F]">
            Failed to load velocity data
          </div>
        ) : velocityData.length === 0 ? (
          <div className="text-center py-12">
            <Activity className="mx-auto h-12 w-12 text-[#3A3A3A]" />
            <h3 className="mt-2 text-sm font-semibold text-white">
              No data available
            </h3>
            <p className="mt-1 text-sm text-[#718096]">
              Complete tasks to see team velocity.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
            {/* KPI Summary */}
            <div className="lg:col-span-1 border-r border-[#1A1A1A] pr-8 flex flex-col justify-center">
              <div className="mb-6">
                <p className="text-xs font-bold tracking-widest text-[#718096] uppercase mb-1">
                  Avg. Weekly Velocity
                </p>
                <div className="flex items-end gap-2">
                  <span className="text-5xl font-bold text-white">
                    {avgVelocity}
                  </span>
                  <span className="text-sm text-[#718096] mb-1">
                    tasks / wk
                  </span>
                </div>
              </div>
              <div className="p-4 bg-[#A68B5B]/5 border border-[#A68B5B]/20 rounded">
                <div className="flex items-center gap-2 mb-2">
                  <TrendingUp className="h-4 w-4 text-[#A68B5B]" />
                  <span className="text-xs font-bold text-[#A68B5B] uppercase tracking-wider">
                    Momentum
                  </span>
                </div>
                <p className="text-xs text-[#E1E1E1] leading-relaxed">
                  Consistent task completion indicates a healthy schedule
                  trajectory. Review any weeks with zero completions.
                </p>
              </div>
            </div>

            {/* Chart Area */}
            <div className="lg:col-span-3 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={velocityData}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#1A1A1A"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="week"
                    stroke="#4A5568"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(value) => value.replace("Week of ", "")}
                  />
                  <YAxis
                    stroke="#4A5568"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0A0A0A",
                      borderColor: "#1A1A1A",
                    }}
                    itemStyle={{ color: "#E1E1E1" }}
                    labelStyle={{ color: "#718096", marginBottom: "4px" }}
                    cursor={{ fill: "#111111" }}
                  />
                  <Bar
                    dataKey="completedTasks"
                    name="Completed Tasks"
                    fill="#A68B5B"
                    radius={[2, 2, 0, 0]}
                    maxBarSize={40}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
