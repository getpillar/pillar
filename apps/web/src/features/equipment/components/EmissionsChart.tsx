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

interface EmissionsChartProps {
  data: { fuelType: string; co2Pounds: number; gallons: number }[];
}

const FUEL_COLORS: Record<string, string> = {
  diesel: "#EF4444",
  gasoline: "#F59E0B",
  propane: "#8B5CF6",
  hybrid: "#10B981",
  electric: "#3B82F6",
};

export function EmissionsChart({ data }: EmissionsChartProps) {
  if (!data.length) {
    return (
      <div className="flex items-center justify-center h-40 text-gray-500 text-sm">
        No emissions data yet. Log fuel usage to see CO₂ breakdown.
      </div>
    );
  }

  const chartData = data.map((d) => ({
    name: d.fuelType.charAt(0).toUpperCase() + d.fuelType.slice(1),
    co2: parseFloat(d.co2Pounds.toFixed(1)),
    gallons: parseFloat(d.gallons.toFixed(1)),
    fuelType: d.fuelType,
  }));

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart
        data={chartData}
        margin={{ top: 5, right: 10, left: 0, bottom: 5 }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke="#1A1A1A" />
        <XAxis
          dataKey="name"
          tick={{ fill: "#9CA3AF", fontSize: 12 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fill: "#9CA3AF", fontSize: 12 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          contentStyle={{
            background: "#111",
            border: "1px solid #1A1A1A",
            color: "#fff",
          }}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          content={({ payload }: any) => {
            if (!payload?.length) return null;
            const d = payload[0]?.payload;
            return (
              <div className="bg-[#111] border border-[#1A1A1A] rounded p-2 text-xs text-white space-y-1">
                <div className="font-medium">{d?.name}</div>
                <div>
                  CO₂: <span className="text-red-400">{d?.co2} lbs</span>
                </div>
                <div>Gallons: {d?.gallons}</div>
              </div>
            );
          }}
        />
        <Bar dataKey="co2" radius={[4, 4, 0, 0]}>
          {chartData.map((entry) => (
            <Cell
              key={entry.fuelType}
              fill={FUEL_COLORS[entry.fuelType] ?? "#A68B5B"}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
