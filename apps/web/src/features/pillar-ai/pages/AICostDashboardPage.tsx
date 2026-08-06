import { useQuery } from "@tanstack/react-query";
import { pillarAIApi } from "@/lib/api/pillar-ai.api";
import { pillarAIKeys } from "@/lib/query-keys";
import {
  DollarSign,
  Coins,
  Cpu,
  BarChart3,
  TrendingUp,
  Activity,
  Loader2,
  RefreshCw,
  ListFilter,
} from "lucide-react";
import { Link } from "react-router-dom";

export function AICostDashboardPage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: pillarAIKeys.costs(),
    queryFn: () => pillarAIApi.getCostAggregation(),
    staleTime: 15_000,
  });

  const totalCost = data?.totalCostUsd ?? 0;
  const totalInput = data?.totalInputTokens ?? 0;
  const totalOutput = data?.totalOutputTokens ?? 0;
  const totalRuns = data?.totalRuns ?? 0;
  const successRate = data?.successRate ?? 100;
  const avgDuration = data?.avgDurationMs ?? 0;

  const models = data?.breakdownByModel ?? [];
  const daily = data?.dailyCosts ?? [];

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl bg-[#0A0A0A] border border-[#1A1A1A]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <DollarSign className="h-6 w-6 text-emerald-400" />
            <h1 className="text-2xl font-bold text-white tracking-tight">
              PillarAI Cost & LLM Analytics Dashboard
            </h1>
          </div>
          <p className="text-xs text-zinc-400">
            Real-time multi-tenant visibility into LLM token consumption,
            provider model expenses, and execution efficiency.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/pillar-ai/runs"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#121212] border border-[#1E1E1E] text-xs font-medium text-zinc-300 hover:text-white hover:border-[#2A2A2A] transition-colors"
          >
            <ListFilter className="h-4 w-4 text-[#A68B5B]" />
            <span>Execution Audit Logs</span>
          </Link>

          <button
            onClick={() => refetch()}
            className="p-2.5 rounded-xl bg-[#121212] border border-[#1E1E1E] text-zinc-400 hover:text-white transition-colors"
            title="Refresh Cost Analytics"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Aggregate Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#0A0A0A] border border-[#1A1A1A] space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Total LLM Cost</span>
            <DollarSign className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-white font-mono">
            ${totalCost.toFixed(5)}
          </p>
          <p className="text-[11px] text-zinc-500">Cumulative AI model spend</p>
        </div>

        <div className="p-5 rounded-xl bg-[#0A0A0A] border border-[#1A1A1A] space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Total Input Tokens</span>
            <Coins className="h-4 w-4 text-blue-400" />
          </div>
          <p className="text-2xl font-bold text-white font-mono">
            {totalInput.toLocaleString()}
          </p>
          <p className="text-[11px] text-zinc-500">
            Prompt context tokens processed
          </p>
        </div>

        <div className="p-5 rounded-xl bg-[#0A0A0A] border border-[#1A1A1A] space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Total Output Tokens</span>
            <TrendingUp className="h-4 w-4 text-purple-400" />
          </div>
          <p className="text-2xl font-bold text-white font-mono">
            {totalOutput.toLocaleString()}
          </p>
          <p className="text-[11px] text-zinc-500">LLM generated tokens</p>
        </div>

        <div className="p-5 rounded-xl bg-[#0A0A0A] border border-[#1A1A1A] space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Total Invocations</span>
            <Activity className="h-4 w-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-white font-mono">
            {totalRuns}{" "}
            <span className="text-xs font-normal text-emerald-400 ml-1">
              ({successRate}% success)
            </span>
          </p>
          <p className="text-[11px] text-zinc-500">
            Avg duration: {avgDuration} ms
          </p>
        </div>
      </div>

      {/* Main Content Sections */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center p-16 text-zinc-400 space-y-3 rounded-xl bg-[#0A0A0A] border border-[#1A1A1A]">
          <Loader2 className="h-7 w-7 animate-spin text-[#A68B5B]" />
          <p className="text-xs">
            Aggregating AI cost metrics and model logs...
          </p>
        </div>
      ) : isError ? (
        <div className="p-8 text-center text-red-400 text-sm rounded-xl bg-[#0A0A0A] border border-red-950/50">
          Failed to load AI cost analytics data.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column: Breakdown by Model (2 cols wide) */}
          <div className="lg:col-span-2 space-y-4">
            <div className="p-5 rounded-xl bg-[#0A0A0A] border border-[#1A1A1A] space-y-4">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-[#A68B5B]" />
                <h2 className="text-sm font-semibold text-white">
                  Provider Model Cost Distribution
                </h2>
              </div>

              {models.length === 0 ? (
                <div className="p-8 text-center text-zinc-500 text-xs italic">
                  No model cost data recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-zinc-300">
                    <thead className="bg-[#0E0E0E] text-zinc-500 uppercase text-[10px] tracking-wider border-b border-[#1A1A1A]">
                      <tr>
                        <th className="p-3">Model</th>
                        <th className="p-3">Runs</th>
                        <th className="p-3">Input Tokens</th>
                        <th className="p-3">Output Tokens</th>
                        <th className="p-3">Cost (USD)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#141414]">
                      {models.map((m) => (
                        <tr
                          key={m.model}
                          className="hover:bg-[#111111] transition-colors font-mono"
                        >
                          <td className="p-3 font-sans font-medium text-white">
                            {m.model}
                          </td>
                          <td className="p-3 text-zinc-400">{m.runs}</td>
                          <td className="p-3 text-zinc-400">
                            {m.inputTokens.toLocaleString()}
                          </td>
                          <td className="p-3 text-zinc-400">
                            {m.outputTokens.toLocaleString()}
                          </td>
                          <td className="p-3 text-emerald-400 font-bold">
                            ${m.costUsd.toFixed(5)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Daily Cost Trends (1 col wide) */}
          <div className="space-y-4">
            <div className="p-5 rounded-xl bg-[#0A0A0A] border border-[#1A1A1A] space-y-4">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-purple-400" />
                <h2 className="text-sm font-semibold text-white">
                  Daily Spend Summary
                </h2>
              </div>

              {daily.length === 0 ? (
                <div className="p-8 text-center text-zinc-500 text-xs italic">
                  No daily trend data available.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[350px] overflow-y-auto pr-1">
                  {daily.map((d) => (
                    <div
                      key={d.date}
                      className="p-3 rounded-lg bg-[#111111] border border-[#1C1C1C] flex items-center justify-between text-xs"
                    >
                      <div className="space-y-0.5">
                        <p className="font-mono text-zinc-300 font-medium">
                          {d.date}
                        </p>
                        <p className="text-[10px] text-zinc-500">
                          {d.runs} runs •{" "}
                          {(d.inputTokens + d.outputTokens).toLocaleString()}{" "}
                          tokens
                        </p>
                      </div>
                      <p className="font-mono font-bold text-emerald-400">
                        ${d.costUsd.toFixed(4)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
