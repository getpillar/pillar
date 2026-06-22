import React from "react";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import type { ConcentrationVendor } from "@pillar/shared";

const PALETTE = [
  "#A68B5B",
  "#3B82F6",
  "#10B981",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#06B6D4",
  "#EC4899",
  "#84CC16",
  "#F97316",
];

interface ConcentrationDonutProps {
  vendors: ConcentrationVendor[];
}

export const ConcentrationDonut: React.FC<ConcentrationDonutProps> = ({
  vendors,
}) => {
  const data = vendors.map((v) => ({
    name: v.vendorName || "Unassigned",
    value: v.totalSpend,
    pct: v.concentrationPct,
    isHighRisk: v.isHighRisk,
  }));

  return (
    <ResponsiveContainer width="100%" height={280}>
      <PieChart>
        <Pie
          data={data}
          cx="50%"
          cy="50%"
          innerRadius={70}
          outerRadius={110}
          dataKey="value"
          paddingAngle={2}
        >
          {data.map((entry, idx) => (
            <Cell
              key={`cell-${idx}`}
              fill={
                entry.isHighRisk ? "#EF4444" : PALETTE[idx % PALETTE.length]
              }
              stroke="transparent"
            />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{
            background: "#111",
            border: "1px solid #1A1A1A",
            color: "#fff",
          }}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          content={({ payload }: any) => {
            if (!payload?.length) return null;
            const { name, value, pct, isHighRisk } = payload[0]?.payload ?? {};
            return (
              <div className="bg-[#111] border border-[#1A1A1A] rounded p-2 text-xs text-white">
                <div className="font-medium">
                  {isHighRisk ? `⚠️ ${name}` : name}
                </div>
                <div>
                  ${Number(value ?? 0).toLocaleString()} ({pct ?? 0}%)
                </div>
              </div>
            );
          }}
        />
        <Legend
          iconType="circle"
          wrapperStyle={{ fontSize: "12px", color: "#9CA3AF" }}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          formatter={(value: string, entry: any) =>
            entry?.payload?.isHighRisk ? `⚠️ ${value}` : value
          }
        />
      </PieChart>
    </ResponsiveContainer>
  );
};
