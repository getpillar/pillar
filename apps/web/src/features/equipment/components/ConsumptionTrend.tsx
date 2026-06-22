import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

interface ConsumptionTrendProps {
  /** Array of data points: { month: "Jan", gallons: 120 } */
  data: { month: string; gallons: number; cost: number }[];
}

export function ConsumptionTrend({ data }: ConsumptionTrendProps) {
  if (!data.length) {
    return (
      <div className="flex items-center justify-center h-40 text-gray-500 text-sm">
        No consumption data yet.
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
        <defs>
          <linearGradient id="gallonGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#A68B5B" stopOpacity={0.3} />
            <stop offset="95%" stopColor="#A68B5B" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#1A1A1A" />
        <XAxis
          dataKey="month"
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
                <div className="font-medium">{d?.month}</div>
                <div>
                  Gallons:{" "}
                  <span className="text-[#A68B5B]">
                    {d?.gallons?.toFixed(1)}
                  </span>
                </div>
                <div>
                  Cost:{" "}
                  <span className="text-green-400">${d?.cost?.toFixed(2)}</span>
                </div>
              </div>
            );
          }}
        />
        <Area
          type="monotone"
          dataKey="gallons"
          stroke="#A68B5B"
          strokeWidth={2}
          fill="url(#gallonGradient)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
