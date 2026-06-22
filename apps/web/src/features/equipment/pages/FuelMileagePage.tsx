import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Fuel, MapPin, DollarSign, Wind, Plus, X } from "lucide-react";
import { PageHeader, LoadingSpinner } from "@/components/ui";
import { fuelMileageApi } from "@/lib/api";
import { FuelLogForm } from "../components/FuelLogForm";
import { MileageLogForm } from "../components/MileageLogForm";
import { EmissionsChart } from "../components/EmissionsChart";
import { ConsumptionTrend } from "../components/ConsumptionTrend";

// ── Reusable KPI card ───────────────────────────────────────────────────────

function KpiCard({
  icon: Icon,
  label,
  value,
  sub,
  color = "text-[#A68B5B]",
  iconBg = "bg-[#A68B5B]/10",
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  sub?: string;
  color?: string;
  iconBg?: string;
}) {
  return (
    <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-5 flex items-center gap-4">
      <div className={`p-2 rounded-lg ${iconBg}`}>
        <Icon className={`w-5 h-5 ${color}`} />
      </div>
      <div>
        <div className="text-xs text-gray-500 mb-0.5">{label}</div>
        <div className="text-xl font-bold text-white">{value}</div>
        {sub && <div className="text-xs text-gray-500 mt-0.5">{sub}</div>}
      </div>
    </div>
  );
}

// ── Trip type badge ──────────────────────────────────────────────────────────

const TRIP_BADGE: Record<string, string> = {
  business: "bg-green-500/10 text-green-400 border-green-500/20",
  commute: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20",
  personal: "bg-gray-500/10 text-gray-400 border-gray-500/20",
};

// ── Page ─────────────────────────────────────────────────────────────────────

export function FuelMileagePage() {
  const { equipmentId, projectId } = useParams<{
    equipmentId?: string;
    projectId?: string;
  }>();
  const [activeTab, setActiveTab] = useState<"fuel" | "mileage">("fuel");
  const [showFuelForm, setShowFuelForm] = useState(false);
  const [showMileageForm, setShowMileageForm] = useState(false);
  const [year] = useState(new Date().getFullYear());

  // ── Fuel queries ─────────────────────────────────────────────────────────
  const fuelLogsQuery = useQuery({
    queryKey: ["fuel-logs", equipmentId ?? projectId],
    queryFn: () =>
      equipmentId
        ? fuelMileageApi.getFuelLogsByEquipment(equipmentId, { limit: 50 })
        : fuelMileageApi.getFuelLogsByProject(projectId!, { limit: 50 }),
    enabled: !!(equipmentId || projectId),
  });

  const fuelSummaryQuery = useQuery({
    queryKey: ["fuel-summary", equipmentId ?? projectId],
    queryFn: () =>
      equipmentId
        ? fuelMileageApi.getFuelSummaryByEquipment(equipmentId)
        : fuelMileageApi.getFuelSummaryByProject(projectId!),
    enabled: !!(equipmentId || projectId),
  });

  // ── Mileage queries ───────────────────────────────────────────────────────
  const mileageLogsQuery = useQuery({
    queryKey: ["mileage-logs", equipmentId ?? projectId],
    queryFn: () =>
      equipmentId
        ? fuelMileageApi.getMileageLogsByEquipment(equipmentId, { limit: 50 })
        : fuelMileageApi.getMileageLogsByProject(projectId!, { limit: 50 }),
    enabled: !!(equipmentId || projectId),
  });

  const mileageSummaryQuery = useQuery({
    queryKey: ["mileage-summary", year],
    queryFn: () => fuelMileageApi.getMileageSummaryYearly(year),
  });

  const fuelLogs = fuelLogsQuery.data?.data ?? [];
  const fuelSummary = fuelSummaryQuery.data;
  const mileageLogs = mileageLogsQuery.data?.data ?? [];
  const mileageSummary = mileageSummaryQuery.data;

  // Build monthly trend data from fuel logs (group by month)
  const trendMap = new Map<string, { gallons: number; cost: number }>();
  for (const log of fuelLogs) {
    const d = new Date(log.fuelDate);
    const key = d.toLocaleString("default", {
      month: "short",
      year: "2-digit",
    });
    const existing = trendMap.get(key) ?? { gallons: 0, cost: 0 };
    trendMap.set(key, {
      gallons: existing.gallons + Number(log.gallons),
      cost: existing.cost + Number(log.totalCost ?? 0),
    });
  }
  const trendData = Array.from(trendMap.entries()).map(([month, v]) => ({
    month,
    ...v,
  }));

  const isLoading = fuelLogsQuery.isLoading || mileageLogsQuery.isLoading;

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
        title="Fuel & Mileage"
        description="Track fuel consumption, emissions, and IRS-deductible mileage for equipment and vehicles."
      />

      {/* Tabs */}
      <div className="flex border-b border-[#1A1A1A]">
        {(["fuel", "mileage"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors capitalize ${
              activeTab === tab
                ? "border-[#A68B5B] text-[#A68B5B]"
                : "border-transparent text-gray-400 hover:text-white"
            }`}
          >
            {tab === "fuel" ? "⛽ Fuel Tracking" : "🛣️ Mileage Tracking"}
          </button>
        ))}
      </div>

      {/* ── FUEL TAB ─────────────────────────────────────────────────────── */}
      {activeTab === "fuel" && (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              icon={Fuel}
              label="Total Gallons"
              value={`${fuelSummary?.totalGallons?.toFixed(1) ?? "0"} gal`}
              iconBg="bg-blue-500/10"
              color="text-blue-400"
            />
            <KpiCard
              icon={DollarSign}
              label="Total Fuel Cost"
              value={`$${fuelSummary?.totalCost?.toFixed(2) ?? "0.00"}`}
              iconBg="bg-green-500/10"
              color="text-green-400"
            />
            <KpiCard
              icon={Wind}
              label="Est. CO₂ Emissions"
              value={`${fuelSummary?.totalCo2Pounds?.toFixed(1) ?? "0"} lbs`}
              sub="EPA estimate"
              iconBg="bg-red-500/10"
              color="text-red-400"
            />
            <KpiCard
              icon={Fuel}
              label="Total Logs"
              value={`${fuelSummary?.logCount ?? 0}`}
              sub="fill events"
            />
          </div>

          {/* Charts */}
          {(fuelSummary?.byFuelType?.length ?? 0) > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-5">
                <h3 className="text-sm font-semibold text-white mb-4">
                  CO₂ by Fuel Type
                </h3>
                <EmissionsChart data={fuelSummary?.byFuelType ?? []} />
              </div>
              <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg p-5">
                <h3 className="text-sm font-semibold text-white mb-4">
                  Monthly Consumption Trend
                </h3>
                <ConsumptionTrend data={trendData} />
              </div>
            </div>
          )}

          {/* Log fuel button + form */}
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg overflow-hidden">
            <div className="p-4 bg-[#111] border-b border-[#1A1A1A] flex justify-between items-center">
              <h2 className="text-base font-semibold text-white">Fuel Logs</h2>
              <button
                onClick={() => setShowFuelForm(!showFuelForm)}
                className="flex items-center gap-2 px-3 py-1.5 bg-[#A68B5B] text-black rounded text-sm font-medium hover:bg-[#8A7048] transition-colors"
              >
                {showFuelForm ? (
                  <X className="w-4 h-4" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                {showFuelForm ? "Cancel" : "Log Fuel"}
              </button>
            </div>

            {showFuelForm && (
              <div className="p-6 border-b border-[#1A1A1A]">
                <FuelLogForm
                  equipmentId={equipmentId ?? ""}
                  projectId={projectId}
                  onSuccess={() => setShowFuelForm(false)}
                  onCancel={() => setShowFuelForm(false)}
                />
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[650px]">
                <thead>
                  <tr className="bg-[#0A0A0A]">
                    {[
                      "Date",
                      "Type",
                      "Gallons",
                      "Cost",
                      "CO₂ (lbs)",
                      "Source",
                      "Meter",
                    ].map((h) => (
                      <th
                        key={h}
                        className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {fuelLogs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-10 text-center text-gray-500 text-sm"
                      >
                        No fuel logs yet. Click "Log Fuel" to get started.
                      </td>
                    </tr>
                  ) : (
                    fuelLogs.map((log) => (
                      <tr
                        key={log.id}
                        className="border-b border-[#1A1A1A] hover:bg-[#111] transition-colors"
                      >
                        <td className="py-3 px-4 text-sm text-gray-300">
                          {new Date(log.fuelDate).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4 text-sm text-white capitalize">
                          {log.fuelType}
                        </td>
                        <td className="py-3 px-4 text-sm text-white font-mono">
                          {Number(log.gallons).toFixed(1)}
                        </td>
                        <td className="py-3 px-4 text-sm text-green-400">
                          {log.totalCost
                            ? `$${Number(log.totalCost).toFixed(2)}`
                            : "—"}
                        </td>
                        <td className="py-3 px-4 text-sm text-red-400">
                          {log.co2Pounds
                            ? Number(log.co2Pounds).toFixed(1)
                            : "—"}
                        </td>
                        <td className="py-3 px-4 text-sm text-gray-400 capitalize">
                          {log.fuelSource.replace(/_/g, " ")}
                        </td>
                        <td className="py-3 px-4 text-sm text-gray-400">
                          {log.meterReading
                            ? `${Number(log.meterReading).toFixed(0)} ${log.meterUnit ?? ""}`
                            : "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── MILEAGE TAB ──────────────────────────────────────────────────── */}
      {activeTab === "mileage" && (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              icon={MapPin}
              label={`${year} Business Miles`}
              value={`${mileageSummary?.businessMiles?.toFixed(1) ?? "0"} mi`}
              iconBg="bg-blue-500/10"
              color="text-blue-400"
            />
            <KpiCard
              icon={DollarSign}
              label="IRS Deduction"
              value={`$${mileageSummary?.totalDeduction?.toFixed(2) ?? "0.00"}`}
              sub={`${year} tax year`}
              iconBg="bg-green-500/10"
              color="text-green-400"
            />
            <KpiCard
              icon={MapPin}
              label="Total Miles"
              value={`${mileageSummary?.totalMiles?.toFixed(1) ?? "0"} mi`}
              sub="all trip types"
            />
            <KpiCard
              icon={MapPin}
              label="Trips"
              value={`${mileageSummary?.tripCount ?? 0}`}
              sub="logged trips"
            />
          </div>

          {/* Monthly breakdown */}
          {(mileageSummary?.byMonth?.length ?? 0) > 0 && (
            <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg overflow-hidden">
              <div className="p-4 border-b border-[#1A1A1A]">
                <h3 className="text-sm font-semibold text-white">
                  {year} Monthly Deduction Summary
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left min-w-[400px]">
                  <thead>
                    <tr className="bg-[#111]">
                      {[
                        "Month",
                        "Business Miles",
                        "IRS Deduction",
                        "Trips",
                      ].map((h) => (
                        <th
                          key={h}
                          className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {mileageSummary?.byMonth.map((row) => (
                      <tr
                        key={row.month}
                        className="border-b border-[#1A1A1A] hover:bg-[#111]"
                      >
                        <td className="py-3 px-4 text-sm text-gray-300">
                          {row.month}
                        </td>
                        <td className="py-3 px-4 text-sm text-white font-mono">
                          {row.miles.toFixed(1)} mi
                        </td>
                        <td className="py-3 px-4 text-sm text-green-400">
                          ${row.deduction.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-sm text-gray-400">
                          {row.trips}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Trip log */}
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] rounded-lg overflow-hidden">
            <div className="p-4 bg-[#111] border-b border-[#1A1A1A] flex justify-between items-center">
              <h2 className="text-base font-semibold text-white">Trip Log</h2>
              <button
                onClick={() => setShowMileageForm(!showMileageForm)}
                className="flex items-center gap-2 px-3 py-1.5 bg-[#A68B5B] text-black rounded text-sm font-medium hover:bg-[#8A7048] transition-colors"
              >
                {showMileageForm ? (
                  <X className="w-4 h-4" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                {showMileageForm ? "Cancel" : "Log Trip"}
              </button>
            </div>

            {showMileageForm && (
              <div className="p-6 border-b border-[#1A1A1A]">
                <MileageLogForm
                  equipmentId={equipmentId ?? ""}
                  projectId={projectId}
                  onSuccess={() => setShowMileageForm(false)}
                  onCancel={() => setShowMileageForm(false)}
                />
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[700px]">
                <thead>
                  <tr className="bg-[#0A0A0A]">
                    {[
                      "Date",
                      "Purpose",
                      "Type",
                      "Miles",
                      "Deduction",
                      "Route",
                    ].map((h) => (
                      <th
                        key={h}
                        className="py-3 px-4 text-xs text-gray-400 font-medium uppercase border-b border-[#1A1A1A]"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {mileageLogs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-10 text-center text-gray-500 text-sm"
                      >
                        No mileage logs yet. Click "Log Trip" to start tracking.
                      </td>
                    </tr>
                  ) : (
                    mileageLogs.map((log) => (
                      <tr
                        key={log.id}
                        className="border-b border-[#1A1A1A] hover:bg-[#111] transition-colors"
                      >
                        <td className="py-3 px-4 text-sm text-gray-300">
                          {new Date(log.tripDate).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4 text-sm text-white max-w-[200px] truncate">
                          {log.purpose}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-semibold capitalize ${TRIP_BADGE[log.tripType] ?? TRIP_BADGE.personal}`}
                          >
                            {log.tripType}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-sm text-white font-mono">
                          {Number(log.totalMiles).toFixed(1)} mi
                        </td>
                        <td className="py-3 px-4 text-sm text-green-400">
                          {log.deductionAmount
                            ? `$${Number(log.deductionAmount).toFixed(2)}`
                            : "—"}
                        </td>
                        <td className="py-3 px-4 text-sm text-gray-400">
                          {log.fromLocation && log.toLocation
                            ? `${log.fromLocation} → ${log.toLocation}`
                            : (log.fromLocation ?? log.toLocation ?? "—")}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
