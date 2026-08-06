import { useQuery } from "@tanstack/react-query";
import { pillarAIApi } from "@/lib/api/pillar-ai.api";
import { pillarAIKeys } from "@/lib/query-keys";
import {
  Activity,
  Cpu,
  Coins,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
  DollarSign,
} from "lucide-react";
import { Link } from "react-router-dom";

export function AIRunsPage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: pillarAIKeys.runs(),
    queryFn: () => pillarAIApi.getRunLogs({ limit: 50 }),
    staleTime: 10_000,
  });

  const runs = data?.runs || [];

  const totalCost = runs.reduce(
    (acc, r) => acc + (Number(r.estimatedCostUsd) || 0),
    0,
  );
  const avgDuration =
    runs.length > 0
      ? Math.round(runs.reduce((acc, r) => acc + r.durationMs, 0) / runs.length)
      : 0;

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 rounded-2xl bg-[#0A0A0A] border border-[#1A1A1A]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-[#A68B5B]" />
            <h1 className="text-2xl font-bold text-white tracking-tight">
              PillarAI Execution Audit Logs
            </h1>
          </div>
          <p className="text-xs text-zinc-400">
            Real-time audit trail of all Mastra agent invocations, token
            consumption, and model costs.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/pillar-ai/costs"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#121212] border border-[#1E1E1E] text-xs font-medium text-zinc-300 hover:text-white hover:border-[#2A2A2A] transition-colors"
          >
            <DollarSign className="h-4 w-4 text-emerald-400" />
            <span>Cost Dashboard</span>
          </Link>

          <button
            onClick={() => refetch()}
            className="p-2.5 rounded-xl bg-[#121212] border border-[#1E1E1E] text-zinc-400 hover:text-white transition-colors"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Aggregate Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-[#0A0A0A] border border-[#1A1A1A] space-y-1">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Cpu className="h-4 w-4 text-purple-400" />
            <span>Total Runs Recorded</span>
          </div>
          <p className="text-2xl font-bold text-white font-mono">
            {runs.length}
          </p>
        </div>

        <div className="p-4 rounded-xl bg-[#0A0A0A] border border-[#1A1A1A] space-y-1">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Clock className="h-4 w-4 text-amber-400" />
            <span>Avg Reasoning Duration</span>
          </div>
          <p className="text-2xl font-bold text-white font-mono">
            {avgDuration} ms
          </p>
        </div>

        <div className="p-4 rounded-xl bg-[#0A0A0A] border border-[#1A1A1A] space-y-1">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Coins className="h-4 w-4 text-emerald-400" />
            <span>Est. Total LLM Cost</span>
          </div>
          <p className="text-2xl font-bold text-white font-mono">
            ${totalCost.toFixed(4)}
          </p>
        </div>
      </div>

      {/* Runs Table */}
      <div className="rounded-xl bg-[#0A0A0A] border border-[#1A1A1A] overflow-hidden">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center p-12 text-zinc-400 space-y-2">
            <Loader2 className="h-6 w-6 animate-spin text-[#A68B5B]" />
            <p className="text-xs">Loading AI audit logs...</p>
          </div>
        ) : isError ? (
          <div className="p-8 text-center text-red-400 text-sm">
            Failed to load AI run logs.
          </div>
        ) : runs.length === 0 ? (
          <div className="p-12 text-center text-zinc-500 text-xs italic">
            No AI runs recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-zinc-300">
              <thead className="bg-[#0E0E0E] text-zinc-500 uppercase text-[10px] tracking-wider border-b border-[#1A1A1A]">
                <tr>
                  <th className="p-4">Status</th>
                  <th className="p-4">Model</th>
                  <th className="p-4">Duration</th>
                  <th className="p-4">Input Tokens</th>
                  <th className="p-4">Output Tokens</th>
                  <th className="p-4">Est. Cost</th>
                  <th className="p-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#141414]">
                {runs.map((r) => (
                  <tr
                    key={r.id}
                    className="hover:bg-[#111111] transition-colors"
                  >
                    <td className="p-4 font-mono">
                      {r.status === "success" ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Success</span>
                        </span>
                      ) : r.status === "skipped" ? (
                        <span className="text-zinc-500">Skipped</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-400">
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Failed</span>
                        </span>
                      )}
                    </td>
                    <td className="p-4 font-mono text-zinc-400">
                      {r.modelUsed}
                    </td>
                    <td className="p-4 font-mono">{r.durationMs} ms</td>
                    <td className="p-4 font-mono text-zinc-400">
                      {r.inputTokens?.toLocaleString() || "0"}
                    </td>
                    <td className="p-4 font-mono text-zinc-400">
                      {r.outputTokens?.toLocaleString() || "0"}
                    </td>
                    <td className="p-4 font-mono text-emerald-400">
                      ${Number(r.estimatedCostUsd || 0).toFixed(5)}
                    </td>
                    <td className="p-4 text-zinc-500">
                      {new Date(r.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
