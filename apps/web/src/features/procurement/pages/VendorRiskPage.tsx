import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, TrendingUp, Shield, Building2 } from "lucide-react";
import { PageHeader, LoadingSpinner } from "@/components/ui";
import { vendorRiskApi } from "@/lib/api";
import { procurementKeys } from "@/lib/query-keys";

// ── Risk badge ──────────────────────────────────────────────────────────────

const RISK_CONFIG = {
  low: {
    label: "Low Risk",
    classes: "bg-green-500/10 text-green-400 border-green-500/20",
  },
  medium: {
    label: "Medium Risk",
    classes: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20",
  },
  high: {
    label: "High Risk",
    classes: "bg-orange-500/10 text-orange-400 border-orange-500/20",
  },
  critical: {
    label: "Critical",
    classes: "bg-red-500/10 text-red-400 border-red-500/20",
  },
} as const;

type RiskCategory = keyof typeof RISK_CONFIG;

const RiskBadge = ({ category }: { category: string }) => {
  const cfg = RISK_CONFIG[(category as RiskCategory) ?? "low"];
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-semibold ${cfg.classes}`}
    >
      {cfg.label}
    </span>
  );
};

// ── Score bar ───────────────────────────────────────────────────────────────

const ScoreBar = ({ score }: { score: number | null }) => {
  const pct = score ?? 50;
  const color =
    pct >= 80
      ? "bg-green-500"
      : pct >= 60
        ? "bg-yellow-500"
        : pct >= 40
          ? "bg-orange-500"
          : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="w-24 h-1.5 bg-[#1A1A1A] rounded-full overflow-hidden">
        <div
          className={`h-full ${color} transition-all duration-500`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-xs text-gray-400 w-8 text-right">
        {score !== null ? score.toFixed(0) : "—"}
      </span>
    </div>
  );
};

// ── Page ────────────────────────────────────────────────────────────────────

export function VendorRiskPage() {
  const [search, setSearch] = useState("");

  const { data: leaderboard = [], isLoading } = useQuery({
    queryKey: procurementKeys.vendorLeaderboard(),
    queryFn: vendorRiskApi.getLeaderboard,
  });

  const filtered = leaderboard.filter(
    (v) =>
      v.companyName.toLowerCase().includes(search.toLowerCase()) ||
      (v.category || "").toLowerCase().includes(search.toLowerCase()),
  );

  // Summary stats
  const criticalCount = leaderboard.filter(
    (v) => v.riskCategory === "critical",
  ).length;
  const highCount = leaderboard.filter((v) => v.riskCategory === "high").length;
  const avgScore =
    leaderboard.length > 0
      ? leaderboard.reduce((s, v) => s + v.overallScore, 0) / leaderboard.length
      : 0;

  if (isLoading) {
    return (
      <div className="flex h-[50vh] items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vendor Risk Dashboard"
        description="Monitor supplier reliability scores, delivery performance, and concentration risk."
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-5 flex items-center gap-4">
          <div className="p-2 bg-blue-500/10 rounded-lg">
            <Building2 className="w-5 h-5 text-blue-400" />
          </div>
          <div>
            <div className="text-xs text-gray-500 mb-0.5">Total Vendors</div>
            <div className="text-2xl font-bold text-white">
              {leaderboard.length}
            </div>
          </div>
        </div>
        <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-5 flex items-center gap-4">
          <div className="p-2 bg-[#A68B5B]/10 rounded-lg">
            <TrendingUp className="w-5 h-5 text-[#A68B5B]" />
          </div>
          <div>
            <div className="text-xs text-gray-500 mb-0.5">Average Score</div>
            <div className="text-2xl font-bold text-white">
              {avgScore.toFixed(1)}
            </div>
          </div>
        </div>
        <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-5 flex items-center gap-4">
          <div className="p-2 bg-orange-500/10 rounded-lg">
            <AlertTriangle className="w-5 h-5 text-orange-400" />
          </div>
          <div>
            <div className="text-xs text-gray-500 mb-0.5">High Risk</div>
            <div className="text-2xl font-bold text-orange-500">
              {highCount}
            </div>
          </div>
        </div>
        <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-5 flex items-center gap-4">
          <div className="p-2 bg-red-500/10 rounded-lg">
            <Shield className="w-5 h-5 text-red-400" />
          </div>
          <div>
            <div className="text-xs text-gray-500 mb-0.5">Critical</div>
            <div className="text-2xl font-bold text-red-500">
              {criticalCount}
            </div>
          </div>
        </div>
      </div>

      {/* Leaderboard */}
      <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg overflow-hidden">
        <div className="p-4 bg-[#111] border-b border-[#1A1A1A] flex flex-col md:flex-row gap-3 justify-between items-center">
          <h2 className="text-base font-semibold text-white">
            Vendor Leaderboard
          </h2>
          <input
            type="text"
            placeholder="Search vendors..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full md:w-64 bg-[#1A1A1A] border border-[#333] text-white px-3 py-2 rounded text-sm focus:outline-none focus:border-[#A68B5B]"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left min-w-[700px]">
            <thead>
              <tr className="bg-[#0A0A0A]">
                <th className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]">
                  #
                </th>
                <th className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]">
                  Vendor
                </th>
                <th className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]">
                  Risk
                </th>
                <th className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]">
                  Overall
                </th>
                <th className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]">
                  Delivery
                </th>
                <th className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]">
                  Quality
                </th>
                <th className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]">
                  Pricing
                </th>
                <th className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]">
                  Logs
                </th>
                <th className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-gray-500">
                    {leaderboard.length === 0
                      ? "No vendors found. Add vendors and log performance events to see scores here."
                      : "No matches."}
                  </td>
                </tr>
              ) : (
                filtered.map((v, idx) => (
                  <tr
                    key={v.vendorId}
                    className="border-b border-[#1A1A1A] hover:bg-[#111] transition-colors"
                  >
                    <td className="py-3 px-4 text-sm text-gray-500 font-mono">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-white">
                        {v.companyName}
                      </div>
                      {v.category && (
                        <div className="text-xs text-gray-500 capitalize">
                          {v.category}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <RiskBadge category={v.riskCategory} />
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">
                          {v.overallScore.toFixed(1)}
                        </span>
                        <div className="w-16 h-1.5 bg-[#1A1A1A] rounded-full overflow-hidden">
                          <div
                            className={`h-full ${v.overallScore >= 80 ? "bg-green-500" : v.overallScore >= 60 ? "bg-yellow-500" : v.overallScore >= 40 ? "bg-orange-500" : "bg-red-500"}`}
                            style={{ width: `${v.overallScore}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <ScoreBar score={v.deliveryScore} />
                    </td>
                    <td className="py-3 px-4">
                      <ScoreBar score={v.qualityScore} />
                    </td>
                    <td className="py-3 px-4">
                      <ScoreBar score={v.priceScore} />
                    </td>
                    <td className="py-3 px-4 text-sm text-gray-400">
                      {v.totalLogs}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        to={`/vendor-risk/${v.vendorId}`}
                        className="text-[#A68B5B] hover:text-white text-sm font-medium transition-colors"
                      >
                        Profile →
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
