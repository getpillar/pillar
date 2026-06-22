import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import { useState } from "react";
import {
  Plus,
  X,
  Calendar,
  ArrowLeft,
  Map,
  CheckCircle,
  XCircle,
  Clock,
  AlertTriangle,
  Building,
} from "lucide-react";
import { utilityLocateApi } from "@/lib/api";
import { PageHeader, EmptyState, StatusBadge } from "@/components/ui";

const STATUS_TABS = [
  { value: "", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "marked", label: "Marked" },
  { value: "cleared", label: "Cleared" },
  { value: "expired", label: "Expired" },
];

const UTILITY_LOCATE_STATUS_VARIANT: Record<
  string,
  "success" | "warning" | "danger" | "neutral"
> = {
  pending: "neutral",
  marked: "success",
  cleared: "neutral",
  expired: "danger",
};

interface CreateForm {
  ticketNumber: string;
  utilityCompany: string;
  requestedAt: string;
  expiresAt: string;
  notes: string;
}

const defaultForm: CreateForm = {
  ticketNumber: "",
  utilityCompany: "",
  requestedAt: "",
  expiresAt: "",
  notes: "",
};

export function UtilityLocatesPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<CreateForm>(defaultForm);

  const { data, isLoading } = useQuery({
    queryKey: ["utility-locates", projectId],
    queryFn: () => utilityLocateApi.listByProject(projectId!),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      utilityLocateApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["utility-locates", projectId],
      });
      setShowCreate(false);
      setForm(defaultForm);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      utilityLocateApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["utility-locates", projectId],
      });
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let locates = (data?.data?.data as any[]) ?? [];

  if (statusFilter) {
    locates = locates.filter((locate) => locate.status === statusFilter);
  }

  const handleCreate = () => {
    createMutation.mutate({
      projectId,
      ticketNumber: form.ticketNumber,
      utilityCompany: form.utilityCompany || undefined,
      requestedAt: form.requestedAt || undefined,
      expiresAt: form.expiresAt || undefined,
      notes: form.notes || undefined,
    });
  };

  const getResultIcon = (status: string) => {
    if (status === "marked")
      return <CheckCircle className="h-4 w-4 text-[#4A9079]" />;
    if (status === "cleared")
      return <CheckCircle className="h-4 w-4 text-[#4A5568]" />;
    if (status === "expired")
      return <XCircle className="h-4 w-4 text-[#9E534F]" />;
    return <Clock className="h-4 w-4 text-[#A68B5B]" />;
  };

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
        title="811 Utility Locates"
        description="Track Call Before You Dig tickets, manage expiration dates, and ensure site safety compliance."
        actions={
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
          >
            <Plus className="h-4 w-4" />
            New Ticket
          </button>
        }
      />

      {/* Status Filter Tabs */}
      <div className="flex gap-1 mb-6 border-b border-[#1A1A1A]">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            onClick={() => setStatusFilter(tab.value)}
            className={`px-4 py-2.5 text-xs font-medium tracking-wide transition-all duration-300 border-b-2 ${
              statusFilter === tab.value
                ? "text-[#A68B5B] border-[#A68B5B]"
                : "text-[#718096] border-transparent hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tickets List */}
      {locates.length === 0 ? (
        <EmptyState
          icon={<Map className="h-6 w-6 text-[#4A5568]" strokeWidth={1.5} />}
          title="No utility locates found"
          description="Create your first 811 ticket to track utility markings on this project."
          action={
            <button
              onClick={() => setShowCreate(true)}
              className="px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
            >
              New Ticket
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {locates.map(
            (locate: {
              id: string;
              ticketNumber: string;
              utilityCompany?: string;
              status: string;
              requestedAt?: string;
              expiresAt?: string;
              notes?: string;
              requestedBy?: { name: string };
            }) => (
              <div
                key={locate.id}
                className="bg-[#0A0A0A] border border-[#1A1A1A] p-5 hover:border-[#2A2A2A] transition-colors"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-4 flex-1">
                    <div className="mt-0.5">{getResultIcon(locate.status)}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-1">
                        <span className="text-[10px] text-[#4A5568] font-mono">
                          TICKET #{locate.ticketNumber}
                        </span>
                        <StatusBadge
                          variant={
                            UTILITY_LOCATE_STATUS_VARIANT[locate.status] ??
                            "neutral"
                          }
                          label={locate.status.replace(/_/g, " ")}
                        />
                      </div>

                      <div className="flex flex-wrap gap-4 text-xs text-[#718096] mt-3">
                        {locate.utilityCompany && (
                          <span className="flex items-center gap-1.5">
                            <Building className="h-3 w-3" />
                            {locate.utilityCompany}
                          </span>
                        )}
                        {locate.requestedAt && (
                          <span className="flex items-center gap-1.5">
                            <Calendar className="h-3 w-3" />
                            Requested:{" "}
                            {new Date(locate.requestedAt).toLocaleDateString()}
                          </span>
                        )}
                        {locate.expiresAt && (
                          <span className="flex items-center gap-1.5">
                            <AlertTriangle className="h-3 w-3" />
                            Expires:{" "}
                            {new Date(locate.expiresAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                      {locate.notes && (
                        <p className="text-xs text-[#E1E1E1] mt-2 line-clamp-2">
                          {locate.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Quick actions */}
                  {["pending"].includes(locate.status) && (
                    <div className="flex gap-2">
                      <button
                        onClick={() =>
                          updateMutation.mutate({
                            id: locate.id,
                            data: { status: "marked" },
                          })
                        }
                        className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#4A9079] border border-[#4A9079]/30 hover:bg-[#4A9079]/10 transition-colors"
                      >
                        Marked
                      </button>
                      <button
                        onClick={() =>
                          updateMutation.mutate({
                            id: locate.id,
                            data: { status: "cleared" },
                          })
                        }
                        className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#4A5568] border border-[#4A5568]/30 hover:bg-[#4A5568]/10 transition-colors"
                      >
                        Cleared
                      </button>
                    </div>
                  )}
                  {["marked", "cleared"].includes(locate.status) && (
                    <div className="flex gap-2">
                      <button
                        onClick={() =>
                          updateMutation.mutate({
                            id: locate.id,
                            data: { status: "expired" },
                          })
                        }
                        className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#9E534F] border border-[#9E534F]/30 hover:bg-[#9E534F]/10 transition-colors"
                      >
                        Set Expired
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ),
          )}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#1A1A1A]">
              <h2 className="text-white font-medium">New 811 Ticket</h2>
              <button
                onClick={() => setShowCreate(false)}
                className="text-[#4A5568] hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-5">
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Ticket Number *
                </label>
                <input
                  type="text"
                  value={form.ticketNumber}
                  onChange={(e) =>
                    setForm({ ...form, ticketNumber: e.target.value })
                  }
                  placeholder="e.g., 20241015-001"
                  className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Utility Company / Locator
                </label>
                <input
                  type="text"
                  value={form.utilityCompany}
                  onChange={(e) =>
                    setForm({ ...form, utilityCompany: e.target.value })
                  }
                  placeholder="e.g., USIC, PG&E"
                  className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Requested Date
                  </label>
                  <input
                    type="date"
                    value={form.requestedAt}
                    onChange={(e) =>
                      setForm({ ...form, requestedAt: e.target.value })
                    }
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Expiration Date
                  </label>
                  <input
                    type="date"
                    value={form.expiresAt}
                    onChange={(e) =>
                      setForm({ ...form, expiresAt: e.target.value })
                    }
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Notes / Instructions
                </label>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={3}
                  placeholder="Scope of locate area, specific instructions..."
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
                disabled={!form.ticketNumber || createMutation.isPending}
                className="px-5 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider hover:bg-[#B89C6C] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {createMutation.isPending ? "Saving..." : "Save Ticket"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
