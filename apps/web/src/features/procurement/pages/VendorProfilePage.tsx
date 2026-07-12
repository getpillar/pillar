import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PageHeader, LoadingSpinner } from "@/components/ui";
import { vendorRiskApi } from "@/lib/api";
import { procurementKeys } from "@/lib/query-keys";
import { RiskRadarChart } from "@/features/procurement/components/RiskRadarChart";
import { PerformanceLogForm } from "@/features/procurement/components/PerformanceLogForm";

const RISK_BADGE: Record<string, string> = {
  low: "bg-green-500/10 text-green-400 border-green-500/20",
  medium: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20",
  high: "bg-orange-500/10 text-orange-400 border-orange-500/20",
  critical: "bg-red-500/10 text-red-400 border-red-500/20",
};

const CATEGORY_COLOR: Record<string, string> = {
  delivery_on_time: "text-green-400",
  delivery_early: "text-green-300",
  delivery_late: "text-red-400",
  delivery_incomplete: "text-red-300",
  quality_pass: "text-green-400",
  quality_fail: "text-red-400",
  quality_incident: "text-orange-400",
  price_competitive: "text-green-400",
  price_above_market: "text-red-400",
  price_below_market: "text-green-300",
  communication_responsive: "text-green-400",
  communication_unresponsive: "text-red-400",
};

export function VendorProfilePage() {
  const { vendorId } = useParams<{ vendorId: string }>();
  const queryClient = useQueryClient();
  const [isLogFormOpen, setIsLogFormOpen] = useState(false);

  const { data: profile, isLoading: profileLoading } = useQuery({
    queryKey: procurementKeys.vendorProfile(vendorId!),
    queryFn: () => vendorRiskApi.getProfile(vendorId!),
    enabled: !!vendorId,
  });

  const { data: logsData, isLoading: logsLoading } = useQuery({
    queryKey: procurementKeys.vendorLogs(vendorId!),
    queryFn: () => vendorRiskApi.getLogs(vendorId!, { limit: 50 }),
    enabled: !!vendorId,
  });

  const recalcMutation = useMutation({
    mutationFn: () => vendorRiskApi.recalculate(vendorId!),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: procurementKeys.vendorProfile(vendorId!),
      });
      queryClient.invalidateQueries({
        queryKey: procurementKeys.vendorLeaderboard(),
      });
    },
  });

  if (profileLoading) {
    return (
      <div className="flex h-[50vh] items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  if (!profile) {
    return <div className="p-8 text-white">Vendor not found.</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/vendor-risk"
          className="text-sm text-gray-400 hover:text-white flex items-center gap-1 mb-4"
        >
          ← Back to Risk Dashboard
        </Link>
        <div className="flex flex-col md:flex-row justify-between items-start gap-4">
          <PageHeader
            title={profile.companyName}
            description={`${profile.category ?? "Supplier"} • Risk Profile`}
          />
          <div className="flex gap-3 mt-4">
            <button
              onClick={() => recalcMutation.mutate()}
              disabled={recalcMutation.isPending}
              className="px-4 py-2 border border-[#333] text-white rounded hover:bg-[#1A1A1A] transition-colors text-sm font-medium disabled:opacity-50"
            >
              {recalcMutation.isPending ? "Recalculating..." : "↻ Recalculate"}
            </button>
            <button
              onClick={() => setIsLogFormOpen(!isLogFormOpen)}
              className="px-4 py-2 bg-[#A68B5B] text-black rounded hover:bg-[#8A7048] transition-colors text-sm font-medium"
            >
              {isLogFormOpen ? "Cancel" : "Log Event"}
            </button>
          </div>
        </div>
      </div>

      {/* Log Form */}
      {isLogFormOpen && (
        <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-6">
          <h3 className="text-base font-semibold text-white mb-4">
            Log Performance Event
          </h3>
          <PerformanceLogForm
            vendorId={vendorId!}
            onSuccess={() => setIsLogFormOpen(false)}
            onCancel={() => setIsLogFormOpen(false)}
          />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Score breakdown */}
        <div className="lg:col-span-1 space-y-4">
          {/* Overall risk badge */}
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-6 text-center">
            <div className="text-4xl font-bold text-white mb-1">
              {profile.overallScore.toFixed(1)}
            </div>
            <div className="text-xs text-gray-500 mb-3">
              Overall Score / 100
            </div>
            <span
              className={`inline-flex items-center px-3 py-1 rounded border text-sm font-semibold ${
                RISK_BADGE[profile.riskCategory] ?? RISK_BADGE.low
              }`}
            >
              {profile.riskCategory.replace("_", " ").toUpperCase()} RISK
            </span>
          </div>

          {/* Dimensional scores */}
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-5 space-y-4">
            {(
              [
                {
                  label: "Delivery",
                  value: profile.deliveryScore,
                  weight: "40%",
                },
                {
                  label: "Quality",
                  value: profile.qualityScore,
                  weight: "35%",
                },
                { label: "Pricing", value: profile.priceScore, weight: "25%" },
              ] as const
            ).map(({ label, value, weight }) => (
              <div key={label}>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-gray-300">{label}</span>
                  <span className="text-gray-500 text-xs">{weight} weight</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 bg-[#1A1A1A] rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-500 ${
                        (value ?? 50) >= 80
                          ? "bg-green-500"
                          : (value ?? 50) >= 60
                            ? "bg-yellow-500"
                            : (value ?? 50) >= 40
                              ? "bg-orange-500"
                              : "bg-red-500"
                      }`}
                      style={{ width: `${value ?? 50}%` }}
                    />
                  </div>
                  <span className="text-white text-sm font-mono w-8 text-right">
                    {value !== null && value !== undefined
                      ? value.toFixed(0)
                      : "—"}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Stats */}
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-5">
            <div className="text-xs text-gray-500 mb-1">
              Total Events Logged
            </div>
            <div className="text-2xl font-bold text-white">
              {profile.totalLogs}
            </div>
            {profile.lastLoggedAt && (
              <>
                <div className="text-xs text-gray-500 mt-3 mb-1">
                  Last Event
                </div>
                <div className="text-sm text-gray-300">
                  {new Date(profile.lastLoggedAt).toLocaleDateString()}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Radar chart + log history */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-6">
            <h3 className="text-base font-semibold text-white mb-4">
              Performance Radar
            </h3>
            <RiskRadarChart
              deliveryScore={profile.deliveryScore}
              qualityScore={profile.qualityScore}
              priceScore={profile.priceScore}
            />
          </div>

          {/* Log history */}
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg overflow-hidden">
            <div className="p-4 border-b border-[#1A1A1A]">
              <h3 className="text-base font-semibold text-white">Event Log</h3>
            </div>
            {logsLoading ? (
              <div className="flex justify-center py-8">
                <LoadingSpinner />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left min-w-[500px]">
                  <thead>
                    <tr className="bg-[#111]">
                      <th className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]">
                        Date
                      </th>
                      <th className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]">
                        Category
                      </th>
                      <th className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]">
                        Score
                      </th>
                      <th className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]">
                        Weight
                      </th>
                      <th className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]">
                        Notes
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {!logsData?.data?.length ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-8 text-center text-gray-500"
                        >
                          No events logged yet. Click "Log Event" to get
                          started.
                        </td>
                      </tr>
                    ) : (
                      logsData.data.map((log) => (
                        <tr
                          key={log.id}
                          className="border-b border-[#1A1A1A] hover:bg-[#111]"
                        >
                          <td className="py-3 px-4 text-sm text-gray-300">
                            {new Date(log.loggedAt).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`text-sm font-medium capitalize ${
                                CATEGORY_COLOR[log.category] ?? "text-gray-300"
                              }`}
                            >
                              {log.category.replace(/_/g, " ")}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-sm font-bold text-white">
                            {log.score}
                          </td>
                          <td className="py-3 px-4 text-sm text-gray-400">
                            ×{Number(log.weight)}
                          </td>
                          <td className="py-3 px-4 text-sm text-gray-400 max-w-[200px] truncate">
                            {log.notes ?? "—"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
