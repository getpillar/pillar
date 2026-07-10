import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { formatCurrency } from "@pillar/shared";
import { Info } from "lucide-react";

type BurndownDataPoint = {
  date: string;
  plannedValue: number;
  actualCost: number;
  earnedValue: number;
};

interface BudgetBurndownChartProps {
  data: BurndownDataPoint[];
  currency?: string;
}

export function BudgetBurndownChart({
  data,
  currency = "USD",
}: BudgetBurndownChartProps) {
  // Tooltip formatter for currency
  const CustomTooltip = ({
    active,
    payload,
    label,
  }: {
    active?: boolean;
    payload?: { name: string; value: number; color?: string }[];
    label?: string;
  }) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-4 shadow-xl">
          <p className="text-white font-medium mb-3 tracking-wide">{label}</p>
          <div className="space-y-2">
            {payload.map(
              (
                entry: { name: string; value: number; color?: string },
                index: number,
              ) => (
                <div key={`item-${index}`} className="flex items-center gap-4">
                  <div className="flex items-center gap-2">
                    <div
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: entry.color }}
                    />
                    <span className="text-sm text-[#8A8A8A]">
                      {entry.name === "plannedValue" && "Planned Value (PV)"}
                      {entry.name === "actualCost" && "Actual Cost (AC)"}
                      {entry.name === "earnedValue" && "Earned Value (EV)"}
                    </span>
                  </div>
                  <span className="text-sm font-medium text-white ml-auto">
                    {formatCurrency(entry.value, currency)}
                  </span>
                </div>
              ),
            )}
          </div>

          {/* Analysis Summary */}
          {payload.length >= 3 && (
            <div className="mt-4 pt-4 border-t border-[#1A1A1A] text-xs text-[#8A8A8A]">
              {(() => {
                const ac =
                  payload.find(
                    (p: { name: string; value: number }) =>
                      p.name === "actualCost",
                  )?.value || 0;
                const ev =
                  payload.find(
                    (p: { name: string; value: number }) =>
                      p.name === "earnedValue",
                  )?.value || 0;
                const pv =
                  payload.find(
                    (p: { name: string; value: number }) =>
                      p.name === "plannedValue",
                  )?.value || 0;

                const cv = ev - ac; // Cost Variance
                const sv = ev - pv; // Schedule Variance

                return (
                  <div className="space-y-1">
                    <p className="flex justify-between">
                      <span>Cost Variance:</span>
                      <span
                        className={
                          cv >= 0 ? "text-[#4A9079]" : "text-[#9E534F]"
                        }
                      >
                        {cv >= 0 ? "+" : ""}
                        {formatCurrency(cv, currency)}
                      </span>
                    </p>
                    <p className="flex justify-between">
                      <span>Schedule Variance:</span>
                      <span
                        className={
                          sv >= 0 ? "text-[#4A9079]" : "text-[#9E534F]"
                        }
                      >
                        {sv >= 0 ? "+" : ""}
                        {formatCurrency(sv, currency)}
                      </span>
                    </p>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="w-full h-full flex flex-col">
      <div className="flex items-center gap-2 mb-2 text-[#8A8A8A] text-xs">
        <Info className="h-3 w-3" />
        <p>
          Earned Value Analysis tracks Project Schedule (EV vs PV) and Cost (EV
          vs AC).
        </p>
      </div>
      <div className="flex-1 min-h-[400px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            margin={{ top: 20, right: 30, left: 20, bottom: 5 }}
          >
            <defs>
              <linearGradient id="colorPV" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#4A5568" stopOpacity={0.3} />
                <stop offset="95%" stopColor="#4A5568" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="colorAC" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#9E534F" stopOpacity={0.3} />
                <stop offset="95%" stopColor="#9E534F" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="colorEV" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#4A9079" stopOpacity={0.3} />
                <stop offset="95%" stopColor="#4A9079" stopOpacity={0} />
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
              fontSize={12}
              tickLine={false}
              axisLine={false}
              tickFormatter={(val) => {
                const date = new Date(val + "-01");
                return date.toLocaleDateString("en-US", {
                  month: "short",
                  year: "numeric",
                });
              }}
            />
            <YAxis
              stroke="#4A5568"
              fontSize={12}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value) =>
                `$${value >= 1000 ? (value / 1000).toFixed(0) + "k" : value}`
              }
            />
            <Tooltip content={<CustomTooltip />} />
            <Legend
              verticalAlign="top"
              height={36}
              iconType="circle"
              formatter={(value) => {
                if (value === "plannedValue")
                  return (
                    <span className="text-[#8A8A8A] text-sm">
                      Planned Value (PV)
                    </span>
                  );
                if (value === "actualCost")
                  return (
                    <span className="text-[#8A8A8A] text-sm">
                      Actual Cost (AC)
                    </span>
                  );
                if (value === "earnedValue")
                  return (
                    <span className="text-[#8A8A8A] text-sm">
                      Earned Value (EV)
                    </span>
                  );
                return value;
              }}
            />

            <Area
              type="monotone"
              dataKey="plannedValue"
              stroke="#4A5568"
              strokeWidth={2}
              strokeDasharray="5 5"
              fillOpacity={1}
              fill="url(#colorPV)"
              activeDot={{ r: 6 }}
            />
            <Area
              type="monotone"
              dataKey="actualCost"
              stroke="#9E534F"
              strokeWidth={2}
              fillOpacity={1}
              fill="url(#colorAC)"
            />
            <Area
              type="monotone"
              dataKey="earnedValue"
              stroke="#4A9079"
              strokeWidth={2}
              fillOpacity={1}
              fill="url(#colorEV)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
