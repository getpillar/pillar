import React from "react";
import {
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  ResponsiveContainer,
  Tooltip,
} from "recharts";

interface RiskRadarChartProps {
  deliveryScore: number | null;
  qualityScore: number | null;
  priceScore: number | null;
}

export const RiskRadarChart: React.FC<RiskRadarChartProps> = ({
  deliveryScore,
  qualityScore,
  priceScore,
}) => {
  const data = [
    { subject: "Delivery", score: deliveryScore ?? 50 },
    { subject: "Quality", score: qualityScore ?? 50 },
    { subject: "Pricing", score: priceScore ?? 50 },
  ];

  return (
    <ResponsiveContainer width="100%" height={220}>
      <RadarChart
        data={data}
        margin={{ top: 10, right: 20, bottom: 10, left: 20 }}
      >
        <PolarGrid stroke="#2A2A2A" />
        <PolarAngleAxis
          dataKey="subject"
          tick={{ fill: "#9CA3AF", fontSize: 13, fontWeight: 500 }}
        />
        <Radar
          name="Score"
          dataKey="score"
          stroke="#A68B5B"
          fill="#A68B5B"
          fillOpacity={0.25}
          dot={{ r: 4, fill: "#A68B5B" }}
        />
        <Tooltip
          contentStyle={{
            background: "#111",
            border: "1px solid #1A1A1A",
            color: "#fff",
          }}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          formatter={(value: any) => [
            `${Number(value).toFixed(1)} / 100`,
            "Score",
          ]}
        />
      </RadarChart>
    </ResponsiveContainer>
  );
};
