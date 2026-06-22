import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import { useState } from "react";
import {
  Plus,
  X,
  ArrowLeft,
  Trash2,
  Recycle,
  Truck,
  Scale,
  DollarSign,
  MapPin,
  Hash,
  Calendar,
  AlertTriangle,
  Leaf,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { wasteManagementApi } from "@/lib/api";
import { PageHeader, EmptyState, StatusBadge } from "@/components/ui";

const WASTE_TYPES = [
  "construction",
  "demolition",
  "concrete",
  "wood",
  "metal",
  "drywall",
  "cardboard",
  "mixed",
  "hazardous",
  "soil",
  "other",
] as const;

const DISPOSAL_METHODS = [
  "landfill",
  "recycling",
  "donation",
  "hazardous_facility",
  "compost",
  "other",
] as const;

const DUMPSTER_SIZES = [
  "10yd",
  "15yd",
  "20yd",
  "30yd",
  "40yd",
  "other",
] as const;

const FILTER_TABS = [
  { value: "", label: "All" },
  { value: "recycling", label: "Recycling" },
  { value: "landfill", label: "Landfill" },
  { value: "hazardous_facility", label: "Hazardous" },
  { value: "donation", label: "Donation" },
  { value: "compost", label: "Compost" },
];

const DISPOSAL_VARIANT: Record<
  string,
  "success" | "warning" | "danger" | "neutral"
> = {
  recycling: "success",
  donation: "success",
  compost: "success",
  landfill: "warning",
  hazardous_facility: "danger",
  other: "neutral",
};

interface CreateForm {
  swapDate: string;
  haulerCompany: string;
  dumpsterSize: string;
  wasteType: string;
  disposalMethod: string;
  estimatedTons: string;
  actualTons: string;
  cost: string;
  ticketNumber: string;
  location: string;
  notes: string;
}

const defaultForm: CreateForm = {
  swapDate: new Date().toISOString().split("T")[0],
  haulerCompany: "",
  dumpsterSize: "20yd",
  wasteType: "construction",
  disposalMethod: "landfill",
  estimatedTons: "",
  actualTons: "",
  cost: "",
  ticketNumber: "",
  location: "",
  notes: "",
};

interface SummaryData {
  totalSwaps: number;
  totalTons: number;
  recycledTons: number;
  recyclingRate: number;
  totalCost: number;
}

export function WasteManagementPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<CreateForm>(defaultForm);

  const qk = ["waste-management", projectId];

  const { data, isLoading } = useQuery({
    queryKey: qk,
    queryFn: () => wasteManagementApi.listByProject(projectId!),
    enabled: !!projectId,
  });

  const { data: summaryData } = useQuery({
    queryKey: [...qk, "summary"],
    queryFn: () => wasteManagementApi.summary(projectId!),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      wasteManagementApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
      setShowCreate(false);
      setForm(defaultForm);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => wasteManagementApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let swaps = (data?.data?.data as any[]) ?? [];
  const summary = (summaryData?.data?.data as SummaryData) ?? null;

  if (filter) {
    swaps = swaps.filter((s) => s.disposalMethod === filter);
  }

  const handleCreate = () => {
    createMutation.mutate({
      projectId,
      swapDate: form.swapDate,
      haulerCompany: form.haulerCompany || undefined,
      dumpsterSize: form.dumpsterSize,
      wasteType: form.wasteType,
      disposalMethod: form.disposalMethod,
      estimatedTons: form.estimatedTons
        ? Number(form.estimatedTons)
        : undefined,
      actualTons: form.actualTons ? Number(form.actualTons) : undefined,
      cost: form.cost ? Number(form.cost) : undefined,
      ticketNumber: form.ticketNumber || undefined,
      location: form.location || undefined,
      notes: form.notes || undefined,
    });
  };

  const getDisposalIcon = (method: string) => {
    if (method === "recycling" || method === "compost" || method === "donation")
      return <Recycle className="h-4 w-4 text-[#4A9079]" />;
    if (method === "hazardous_facility")
      return <AlertTriangle className="h-4 w-4 text-[#9E534F]" />;
    return <Trash2 className="h-4 w-4 text-[#A68B5B]" />;
  };

  const formatLabel = (s: string) => s.replace(/_/g, " ");

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border border-[#A68B5B] border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <Link
          to={`/projects/${projectId}`}
          className="inline-flex items-center gap-2 text-sm text-[#718096] hover:text-[#A68B5B] transition-colors mb-4"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Project
        </Link>
      </div>

      <PageHeader
        label="Field Operations"
        title="Waste Management & Dumpster Tracking"
        description="Log dumpster swaps, track recycling metrics vs. landfill, and monitor waste disposal costs."
        actions={
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
          >
            <Plus className="h-4 w-4" />
            Log Swap
          </button>
        }
      />

      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <SummaryCard
            icon={Truck}
            label="Total Swaps"
            value={String(summary.totalSwaps)}
          />
          <SummaryCard
            icon={Scale}
            label="Total Tonnage"
            value={`${summary.totalTons} T`}
          />
          <SummaryCard
            icon={Leaf}
            label="Recycling Rate"
            value={`${summary.recyclingRate}%`}
            accent={summary.recyclingRate >= 50}
          />
          <SummaryCard
            icon={DollarSign}
            label="Total Cost"
            value={`$${summary.totalCost.toLocaleString()}`}
          />
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex gap-1 mb-6 border-b border-[#1A1A1A]">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.value}
            onClick={() => setFilter(tab.value)}
            className={`px-4 py-2.5 text-xs font-medium tracking-wide transition-all duration-300 border-b-2 ${
              filter === tab.value
                ? "text-[#A68B5B] border-[#A68B5B]"
                : "text-[#718096] border-transparent hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Swaps List */}
      {swaps.length === 0 ? (
        <EmptyState
          icon={
            <Recycle className="h-6 w-6 text-[#4A5568]" strokeWidth={1.5} />
          }
          title="No dumpster swaps logged"
          description="Start tracking waste disposal by logging your first dumpster swap."
          action={
            <button
              onClick={() => setShowCreate(true)}
              className="px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
            >
              Log Swap
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {swaps.map(
            (swap: {
              id: string;
              swapNumber: string;
              swapDate: string;
              haulerCompany?: string;
              dumpsterSize: string;
              wasteType: string;
              disposalMethod: string;
              estimatedTons?: number;
              actualTons?: number;
              cost?: number;
              ticketNumber?: string;
              location?: string;
              notes?: string;
              logger?: { name: string };
            }) => (
              <div
                key={swap.id}
                className="bg-[#0A0A0A] border border-[#1A1A1A] p-5 hover:border-[#2A2A2A] transition-colors"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-4 flex-1">
                    <div className="mt-0.5">
                      {getDisposalIcon(swap.disposalMethod)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-1">
                        <span className="text-[10px] text-[#4A5568] font-mono">
                          {swap.swapNumber}
                        </span>
                        <StatusBadge
                          variant={
                            DISPOSAL_VARIANT[swap.disposalMethod] ?? "neutral"
                          }
                          label={formatLabel(swap.disposalMethod)}
                        />
                        <span className="text-[10px] text-[#4A5568] px-2 py-0.5 border border-[#1A1A1A]">
                          {swap.dumpsterSize}
                        </span>
                      </div>

                      <p className="text-sm text-white mt-1">
                        {formatLabel(swap.wasteType)}
                        {swap.haulerCompany && (
                          <span className="text-[#718096]">
                            {" "}
                            · {swap.haulerCompany}
                          </span>
                        )}
                      </p>

                      <div className="flex flex-wrap gap-4 text-xs text-[#718096] mt-3">
                        <span className="flex items-center gap-1.5">
                          <Calendar className="h-3 w-3" />
                          {new Date(swap.swapDate).toLocaleDateString()}
                        </span>
                        {(swap.actualTons ?? swap.estimatedTons) != null && (
                          <span className="flex items-center gap-1.5">
                            <Scale className="h-3 w-3" />
                            {swap.actualTons ?? swap.estimatedTons} tons
                            {swap.actualTons ? "" : " (est)"}
                          </span>
                        )}
                        {swap.cost != null && (
                          <span className="flex items-center gap-1.5">
                            <DollarSign className="h-3 w-3" />$
                            {Number(swap.cost).toLocaleString()}
                          </span>
                        )}
                        {swap.ticketNumber && (
                          <span className="flex items-center gap-1.5">
                            <Hash className="h-3 w-3" />
                            {swap.ticketNumber}
                          </span>
                        )}
                        {swap.location && (
                          <span className="flex items-center gap-1.5">
                            <MapPin className="h-3 w-3" />
                            {swap.location}
                          </span>
                        )}
                      </div>

                      {swap.notes && (
                        <p className="text-xs text-[#E1E1E1] mt-2 line-clamp-2">
                          {swap.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        if (confirm("Delete this swap record?")) {
                          deleteMutation.mutate(swap.id);
                        }
                      }}
                      className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#9E534F] border border-[#9E534F]/30 hover:bg-[#9E534F]/10 transition-colors"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ),
          )}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#1A1A1A]">
              <h2 className="text-white font-medium">Log Dumpster Swap</h2>
              <button
                onClick={() => setShowCreate(false)}
                className="text-[#4A5568] hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-5">
              {/* Row 1: Date & Hauler */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Swap Date *
                  </label>
                  <input
                    type="date"
                    value={form.swapDate}
                    onChange={(e) =>
                      setForm({ ...form, swapDate: e.target.value })
                    }
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Hauler Company
                  </label>
                  <input
                    type="text"
                    value={form.haulerCompany}
                    onChange={(e) =>
                      setForm({ ...form, haulerCompany: e.target.value })
                    }
                    placeholder="e.g., Waste Management"
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
              </div>

              {/* Row 2: Size, Waste Type, Disposal */}
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Dumpster Size *
                  </label>
                  <select
                    value={form.dumpsterSize}
                    onChange={(e) =>
                      setForm({ ...form, dumpsterSize: e.target.value })
                    }
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                  >
                    {DUMPSTER_SIZES.map((s) => (
                      <option key={s} value={s}>
                        {s === "other" ? "Other" : s.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Waste Type *
                  </label>
                  <select
                    value={form.wasteType}
                    onChange={(e) =>
                      setForm({ ...form, wasteType: e.target.value })
                    }
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                  >
                    {WASTE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {formatLabel(t)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Disposal Method *
                  </label>
                  <select
                    value={form.disposalMethod}
                    onChange={(e) =>
                      setForm({ ...form, disposalMethod: e.target.value })
                    }
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                  >
                    {DISPOSAL_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {formatLabel(m)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 3: Tonnage & Cost */}
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Estimated Tons
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.estimatedTons}
                    onChange={(e) =>
                      setForm({ ...form, estimatedTons: e.target.value })
                    }
                    placeholder="0.00"
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Actual Tons
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.actualTons}
                    onChange={(e) =>
                      setForm({ ...form, actualTons: e.target.value })
                    }
                    placeholder="0.00"
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Cost ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.cost}
                    onChange={(e) => setForm({ ...form, cost: e.target.value })}
                    placeholder="0.00"
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
              </div>

              {/* Row 4: Ticket & Location */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Hauler Ticket #
                  </label>
                  <input
                    type="text"
                    value={form.ticketNumber}
                    onChange={(e) =>
                      setForm({ ...form, ticketNumber: e.target.value })
                    }
                    placeholder="Manifest number"
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Location on Site
                  </label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) =>
                      setForm({ ...form, location: e.target.value })
                    }
                    placeholder="e.g., North lot"
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Notes
                </label>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={3}
                  placeholder="Additional details about this swap..."
                  className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors resize-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-[#1A1A1A]">
              <button
                onClick={() => setShowCreate(false)}
                className="px-5 py-2.5 text-xs text-[#718096] hover:text-white transition-colors uppercase tracking-wider"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={!form.swapDate || createMutation.isPending}
                className="px-5 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider hover:bg-[#B89C6C] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {createMutation.isPending ? "Saving..." : "Save Swap"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  accent = false,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-5">
      <div className="flex items-center gap-3">
        <div
          className={`w-10 h-10 border flex items-center justify-center ${
            accent
              ? "border-[#4A9079] text-[#4A9079]"
              : "border-[#2A2A2A] text-[#4A5568]"
          }`}
        >
          <Icon className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <p className="text-xs tracking-[0.15em] text-[#4A5568] uppercase">
            {label}
          </p>
          <p className="text-lg font-medium text-white tracking-tight">
            {value}
          </p>
        </div>
      </div>
    </div>
  );
}
