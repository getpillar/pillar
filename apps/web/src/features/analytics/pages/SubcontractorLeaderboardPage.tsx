import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Trophy,
  Search,
  ArrowUpDown,
  ArrowRight,
  ShieldAlert,
  AlertTriangle,
} from "lucide-react";
import { api } from "@/lib/api";
import { analyticsKeys } from "@/lib/query-keys";

interface SubcontractorPerformance {
  id: string;
  companyName: string;
  trade: string;
  rating: number;
  completedJobs: number;
  taskCompletionPercent: number;
  onTimePercent: number;
  defectRate: number;
  safetyIncidents: number;
  totalTasksAssigned: number;
}

type SortField =
  | "companyName"
  | "rating"
  | "taskCompletionPercent"
  | "onTimePercent"
  | "defectRate"
  | "safetyIncidents";

export function SubcontractorLeaderboardPage() {
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<SortField>(
    "taskCompletionPercent",
  );
  const [sortDesc, setSortDesc] = useState(true);

  const { data, isLoading } = useQuery({
    queryKey: analyticsKeys.subcontractorPerformance(),
    queryFn: () =>
      api.get<{ data: SubcontractorPerformance[] }>(
        "/analytics/subcontractor-performance",
      ),
  });

  const filteredAndSorted = useMemo(() => {
    const subs = data?.data?.data || [];
    let result = [...subs];

    if (search) {
      const q = search.toLowerCase();
      result = result.filter(
        (s) =>
          s.companyName.toLowerCase().includes(q) ||
          s.trade.toLowerCase().includes(q),
      );
    }

    result.sort((a, b) => {
      // eslint-disable-next-line security/detect-object-injection
      const aVal = a[sortField];
      // eslint-disable-next-line security/detect-object-injection
      const bVal = b[sortField];

      if (typeof aVal === "string" && typeof bVal === "string") {
        return sortDesc ? bVal.localeCompare(aVal) : aVal.localeCompare(bVal);
      } else {
        return sortDesc
          ? (bVal as number) - (aVal as number)
          : (aVal as number) - (bVal as number);
      }
    });

    return result;
  }, [data, search, sortField, sortDesc]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDesc(!sortDesc);
    } else {
      setSortField(field);
      setSortDesc(true);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#A68B5B] border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.2em] text-[#A68B5B] uppercase mb-3 flex items-center gap-2">
            <Trophy className="h-4 w-4" /> Performance Leaderboard
          </p>
          <h1 className="text-3xl font-medium text-white tracking-tight">
            Top Subcontractors
          </h1>
          <p className="text-sm text-[#4A5568] mt-1">
            Ranked by task completion, on-time delivery, and safety records.
          </p>
        </div>
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Search className="h-4 w-4 text-[#4A5568]" />
          </div>
          <input
            type="text"
            placeholder="Search by name or trade..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full md:w-64 bg-[#0A0A0A] border border-[#1A1A1A] pl-10 pr-4 py-2 text-sm text-white placeholder:text-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
          />
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-[#0A0A0A] border border-[#1A1A1A]">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#1A1A1A]">
                <th className="text-left p-4 text-xs tracking-[0.15em] text-[#4A5568] uppercase font-medium min-w-[200px]">
                  <button
                    onClick={() => handleSort("companyName")}
                    className="flex items-center gap-2 hover:text-white transition-colors"
                  >
                    Subcontractor
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="text-left p-4 text-xs tracking-[0.15em] text-[#4A5568] uppercase font-medium">
                  Trade
                </th>
                <th className="text-right p-4 text-xs tracking-[0.15em] text-[#4A5568] uppercase font-medium">
                  <button
                    onClick={() => handleSort("rating")}
                    className="flex items-center justify-end gap-2 hover:text-white transition-colors w-full"
                  >
                    Rating
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="text-right p-4 text-xs tracking-[0.15em] text-[#4A5568] uppercase font-medium">
                  <button
                    onClick={() => handleSort("taskCompletionPercent")}
                    className="flex items-center justify-end gap-2 hover:text-white transition-colors w-full"
                  >
                    Task Completion
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="text-right p-4 text-xs tracking-[0.15em] text-[#4A5568] uppercase font-medium">
                  <button
                    onClick={() => handleSort("onTimePercent")}
                    className="flex items-center justify-end gap-2 hover:text-white transition-colors w-full"
                  >
                    On Time %
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="text-right p-4 text-xs tracking-[0.15em] text-[#4A5568] uppercase font-medium">
                  <button
                    onClick={() => handleSort("defectRate")}
                    className="flex items-center justify-end gap-2 hover:text-white transition-colors w-full"
                  >
                    Defects
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="text-right p-4 text-xs tracking-[0.15em] text-[#4A5568] uppercase font-medium">
                  <button
                    onClick={() => handleSort("safetyIncidents")}
                    className="flex items-center justify-end gap-2 hover:text-white transition-colors w-full"
                  >
                    Incidents
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="p-4"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1A1A]">
              {filteredAndSorted.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="p-12 text-center text-[#4A5568] text-sm"
                  >
                    No subcontractors found matching your criteria
                  </td>
                </tr>
              ) : (
                filteredAndSorted.map((sub, index) => (
                  <tr
                    key={sub.id}
                    className="hover:bg-[#111111]/[0.01] transition-colors"
                  >
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <div className="w-6 h-6 rounded flex items-center justify-center bg-[#1A1A1A] text-xs font-medium text-[#718096]">
                          #{index + 1}
                        </div>
                        <span className="text-white font-medium">
                          {sub.companyName}
                        </span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="inline-flex items-center px-2 py-1 bg-[#1A1A1A] text-xs font-medium text-[#718096] uppercase tracking-wide">
                        {sub.trade}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      <span
                        className={`text-sm tabular-nums font-medium ${
                          sub.rating >= 4.5
                            ? "text-[#A68B5B]"
                            : sub.rating >= 3.5
                              ? "text-[#4A9079]"
                              : "text-[#D4796E]"
                        }`}
                      >
                        {sub.rating.toFixed(2)}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-3 min-w-[120px]">
                        <div className="w-16 h-1.5 bg-[#1A1A1A] overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              sub.taskCompletionPercent >= 90
                                ? "bg-[#4A9079]"
                                : sub.taskCompletionPercent >= 70
                                  ? "bg-[#A68B5B]"
                                  : "bg-[#9E534F]"
                            }`}
                            style={{
                              width: `${Math.min(
                                sub.taskCompletionPercent,
                                100,
                              )}%`,
                            }}
                          />
                        </div>
                        <span className="text-xs text-[#E1E1E1] tabular-nums">
                          {Math.round(sub.taskCompletionPercent)}%
                        </span>
                      </div>
                      <div className="text-[10px] text-[#4A5568] mt-1 text-right">
                        {sub.totalTasksAssigned} Tasks
                      </div>
                    </td>
                    <td className="p-4 text-right text-[#E1E1E1] tabular-nums">
                      {Math.round(sub.onTimePercent)}%
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {sub.defectRate > 0 && (
                          <AlertTriangle className="h-3 w-3 text-[#D4796E]" />
                        )}
                        <span className="text-white">{sub.defectRate}</span>
                      </div>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {sub.safetyIncidents > 0 && (
                          <ShieldAlert className="h-3 w-3 text-[#D4796E]" />
                        )}
                        <span className="text-white">
                          {sub.safetyIncidents}
                        </span>
                      </div>
                    </td>
                    <td className="p-4 text-right">
                      <Link
                        to={`/subcontractors/${sub.id}`}
                        className="text-[#4A5568] hover:text-[#A68B5B] transition-colors"
                      >
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
