import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import { submittalsApi } from "@/lib/api";
import {
  Search,
  Plus,
  X,
  ArrowLeft,
  Clock,
  CheckCircle2,
  AlertCircle,
  Calendar,
  User,
  FileCheck,
  Trash2,
} from "lucide-react";
import { PageHeader, EmptyState, StatusBadge } from "@/components/ui";
import type { StatusVariant } from "@/components/ui/StatusBadge";

// ── Constants ────────────────────────────────────────────────────────────────

const SUBMITTAL_TYPES = [
  "product_data",
  "shop_drawing",
  "sample",
  "mockup",
  "other",
] as const;

const PRIORITIES = ["low", "normal", "high", "urgent"] as const;

const BALL_IN_COURT_OPTIONS = [
  "contractor",
  "architect",
  "engineer",
  "owner",
  "consultant",
] as const;

const STATUS_OPTIONS = [
  "draft",
  "open",
  "under_review",
  "approved",
  "approved_as_noted",
  "revise_and_resubmit",
  "rejected",
  "closed",
] as const;

const FILTER_TABS = [
  { value: "all", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "open", label: "Open" },
  { value: "under_review", label: "Under Review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "closed", label: "Closed" },
];

const STATUS_VARIANT: Record<string, StatusVariant> = {
  draft: "neutral",
  open: "warning",
  under_review: "warning",
  approved: "success",
  approved_as_noted: "success",
  closed: "success",
  revise_and_resubmit: "danger",
  rejected: "danger",
};

// ── Types ────────────────────────────────────────────────────────────────────

interface SubmittalRow {
  id: string;
  submittalNumber: string;
  title: string;
  description?: string | null;
  type: string;
  specSection?: string | null;
  status: string;
  priority: string;
  ballInCourt: string;
  dueDate: string;
  dateSubmitted?: string | null;
  dateReviewed?: string | null;
  officialResponse?: string | null;
  assignedTo?: { id: string; name: string; avatarUrl?: string | null } | null;
  creator?: { id: string; name: string } | null;
  reviewedBy?: { id: string; name: string } | null;
  createdAt: string;
}

interface CreateForm {
  title: string;
  description: string;
  type: string;
  specSection: string;
  priority: string;
  dueDate: string;
  assignedToId: string;
}

const defaultCreateForm: CreateForm = {
  title: "",
  description: "",
  type: "product_data",
  specSection: "",
  priority: "normal",
  dueDate: new Date(Date.now() + 14 * 86400000).toISOString().split("T")[0],
  assignedToId: "",
};

// ── Component ────────────────────────────────────────────────────────────────

export function SubmittalsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<CreateForm>(defaultCreateForm);

  const qk = ["submittals", projectId];

  // ── Queries ──────────────────────────────────────────────────────────────

  const { data, isLoading } = useQuery({
    queryKey: qk,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    queryFn: () =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      submittalsApi.listByProject(projectId!).then((r: any) => r.data),
    enabled: !!projectId,
  });

  const detailQuery = useQuery({
    queryKey: ["submittal-detail", selectedId],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    queryFn: () => submittalsApi.get(selectedId!).then((r: any) => r.data),
    enabled: !!selectedId,
  });

  // ── Mutations ────────────────────────────────────────────────────────────

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      submittalsApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
      setShowCreate(false);
      setForm(defaultCreateForm);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: Record<string, unknown>;
    }) => submittalsApi.update(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
      if (selectedId)
        queryClient.invalidateQueries({
          queryKey: ["submittal-detail", selectedId],
        });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => submittalsApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
      setSelectedId(null);
    },
  });

  // ── Derived data ─────────────────────────────────────────────────────────

  const allSubmittals: SubmittalRow[] = data?.data ?? [];
  let submittals =
    filter === "all"
      ? allSubmittals
      : allSubmittals.filter((s) => s.status === filter);

  if (searchTerm.trim()) {
    const q = searchTerm.toLowerCase();
    submittals = submittals.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.submittalNumber.toLowerCase().includes(q) ||
        s.specSection?.toLowerCase().includes(q),
    );
  }

  const selectedSubmittal: SubmittalRow | undefined = detailQuery.data?.data;

  const formatLabel = (s: string) => s.replace(/_/g, " ");

  // ── Handlers ─────────────────────────────────────────────────────────────

  const handleCreate = () => {
    createMutation.mutate({
      projectId,
      title: form.title,
      description: form.description || undefined,
      type: form.type,
      specSection: form.specSection || undefined,
      priority: form.priority,
      dueDate: form.dueDate,
      assignedToId: form.assignedToId || undefined,
    });
  };

  const handleStatusChange = (id: string, status: string) => {
    updateMutation.mutate({ id, payload: { status } });
  };

  // ── Render helpers ───────────────────────────────────────────────────────

  const getStatusIcon = (status: string) => {
    if (["closed", "approved", "approved_as_noted"].includes(status))
      return <CheckCircle2 className="h-4 w-4" />;
    if (["rejected", "revise_and_resubmit"].includes(status))
      return <AlertCircle className="h-4 w-4" />;
    return <Clock className="h-4 w-4" />;
  };

  // ── Loading ──────────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border border-[#A68B5B] border-t-transparent animate-spin" />
      </div>
    );
  }

  // ── JSX ──────────────────────────────────────────────────────────────────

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
        label="Document Management"
        title="Submittal Logs"
        description="Track product data, shop drawings, and samples requiring architect approval."
        actions={
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
          >
            <Plus className="h-4 w-4" />
            New Submittal
          </button>
        }
      />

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

      {/* Search */}
      <div className="relative w-full sm:w-72 mb-6">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A5568]" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search submittals..."
          className="w-full pl-9 pr-4 py-2 bg-[#111111] border border-[#1A1A1A] text-white focus:outline-none focus:border-[#A68B5B] transition-colors placeholder-[#4A5568] text-sm"
        />
      </div>

      {/* List */}
      {submittals.length === 0 ? (
        <EmptyState
          icon={
            <FileCheck className="h-6 w-6 text-[#4A5568]" strokeWidth={1.5} />
          }
          title="No submittals found"
          description="Start tracking submittals by creating your first one."
          action={
            <button
              onClick={() => setShowCreate(true)}
              className="px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
            >
              New Submittal
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {submittals.map((sub) => (
            <button
              key={sub.id}
              onClick={() => setSelectedId(sub.id)}
              className="w-full text-left bg-[#0A0A0A] border border-[#1A1A1A] p-5 hover:border-[#2A2A2A] transition-colors"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-4 flex-1 min-w-0">
                  <div className="mt-0.5">{getStatusIcon(sub.status)}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-1 flex-wrap">
                      <span className="text-[10px] text-[#4A5568] font-mono">
                        {sub.submittalNumber}
                      </span>
                      <StatusBadge
                        variant={STATUS_VARIANT[sub.status] ?? "neutral"}
                        label={formatLabel(sub.status)}
                      />
                      <span className="text-[10px] text-[#6B8EC4] px-2 py-0.5 border border-[#6B8EC4]/20 bg-[#6B8EC4]/10 uppercase tracking-widest">
                        {formatLabel(sub.type)}
                      </span>
                      {sub.priority !== "normal" && (
                        <StatusBadge
                          variant={
                            sub.priority === "urgent"
                              ? "danger"
                              : sub.priority === "high"
                                ? "warning"
                                : "neutral"
                          }
                          label={sub.priority}
                        />
                      )}
                    </div>
                    <p className="text-sm text-white mt-1 truncate">
                      {sub.title}
                    </p>
                    <div className="flex flex-wrap gap-4 text-xs text-[#718096] mt-3">
                      <span className="flex items-center gap-1.5">
                        <Calendar className="h-3 w-3" />
                        Due {new Date(sub.dueDate).toLocaleDateString()}
                      </span>
                      <span className="flex items-center gap-1.5 capitalize">
                        <User className="h-3 w-3" />
                        {sub.ballInCourt}
                      </span>
                      {sub.assignedTo && (
                        <span className="text-white">
                          {sub.assignedTo.name}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* ── Create Modal ──────────────────────────────────────────────────── */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#1A1A1A]">
              <h2 className="text-white font-medium">New Submittal</h2>
              <button
                onClick={() => setShowCreate(false)}
                className="text-[#4A5568] hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-5">
              {/* Title */}
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Title *
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g., Structural Steel Shop Drawings"
                  className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                />
              </div>
              {/* Type & Priority */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Type *
                  </label>
                  <select
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value })}
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                  >
                    {SUBMITTAL_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {formatLabel(t)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Priority
                  </label>
                  <select
                    value={form.priority}
                    onChange={(e) =>
                      setForm({ ...form, priority: e.target.value })
                    }
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {formatLabel(p)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {/* Spec Section & Due Date */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Spec Section
                  </label>
                  <input
                    type="text"
                    value={form.specSection}
                    onChange={(e) =>
                      setForm({ ...form, specSection: e.target.value })
                    }
                    placeholder="e.g., 05 12 00"
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                    Due Date *
                  </label>
                  <input
                    type="date"
                    value={form.dueDate}
                    onChange={(e) =>
                      setForm({ ...form, dueDate: e.target.value })
                    }
                    className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                  />
                </div>
              </div>
              {/* Description */}
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Description
                </label>
                <textarea
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  rows={3}
                  placeholder="Details about the submittal..."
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
                disabled={
                  !form.title.trim() ||
                  !form.dueDate ||
                  createMutation.isPending
                }
                className="px-5 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider hover:bg-[#B89C6C] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {createMutation.isPending ? "Creating..." : "Create Submittal"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Detail / Edit Modal ───────────────────────────────────────────── */}
      {selectedId && selectedSubmittal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#1A1A1A]">
              <div>
                <span className="text-[10px] text-[#4A5568] font-mono mr-3">
                  {selectedSubmittal.submittalNumber}
                </span>
                <StatusBadge
                  variant={
                    STATUS_VARIANT[selectedSubmittal.status] ?? "neutral"
                  }
                  label={formatLabel(selectedSubmittal.status)}
                />
              </div>
              <button
                onClick={() => setSelectedId(null)}
                className="text-[#4A5568] hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-6">
              <div>
                <h2 className="text-xl text-white font-medium mb-1">
                  {selectedSubmittal.title}
                </h2>
                {selectedSubmittal.description && (
                  <p className="text-sm text-[#718096] mt-2">
                    {selectedSubmittal.description}
                  </p>
                )}
              </div>

              {/* Meta Grid */}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <MetaItem
                  label="Type"
                  value={formatLabel(selectedSubmittal.type)}
                />
                <MetaItem
                  label="Priority"
                  value={formatLabel(selectedSubmittal.priority)}
                />
                <MetaItem
                  label="Ball in Court"
                  value={formatLabel(selectedSubmittal.ballInCourt)}
                />
                <MetaItem
                  label="Due Date"
                  value={new Date(
                    selectedSubmittal.dueDate,
                  ).toLocaleDateString()}
                />
                {selectedSubmittal.specSection && (
                  <MetaItem
                    label="Spec Section"
                    value={selectedSubmittal.specSection}
                  />
                )}
                {selectedSubmittal.assignedTo && (
                  <MetaItem
                    label="Assigned To"
                    value={selectedSubmittal.assignedTo.name}
                  />
                )}
                {selectedSubmittal.creator && (
                  <MetaItem
                    label="Created By"
                    value={selectedSubmittal.creator.name}
                  />
                )}
                {selectedSubmittal.dateSubmitted && (
                  <MetaItem
                    label="Submitted"
                    value={new Date(
                      selectedSubmittal.dateSubmitted,
                    ).toLocaleDateString()}
                  />
                )}
                {selectedSubmittal.reviewedBy && (
                  <MetaItem
                    label="Reviewed By"
                    value={selectedSubmittal.reviewedBy.name}
                  />
                )}
              </div>

              {/* Official Response */}
              {selectedSubmittal.officialResponse && (
                <div className="bg-[#111111] border border-[#1A1A1A] p-4">
                  <p className="text-[10px] text-[#4A5568] uppercase tracking-widest mb-2">
                    Official Response
                  </p>
                  <p className="text-sm text-[#E1E1E1] whitespace-pre-line">
                    {selectedSubmittal.officialResponse}
                  </p>
                </div>
              )}

              {/* Status Update */}
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Update Status
                </label>
                <div className="flex flex-wrap gap-2">
                  {STATUS_OPTIONS.filter(
                    (s) => s !== selectedSubmittal.status,
                  ).map((s) => (
                    <button
                      key={s}
                      onClick={() =>
                        handleStatusChange(selectedSubmittal.id, s)
                      }
                      disabled={updateMutation.isPending}
                      className="px-3 py-1.5 text-[10px] uppercase tracking-wider border border-[#1A1A1A] text-[#718096] hover:text-[#A68B5B] hover:border-[#A68B5B]/40 transition-colors disabled:opacity-50"
                    >
                      {formatLabel(s)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Ball in Court Update */}
              <div>
                <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                  Update Ball in Court
                </label>
                <div className="flex flex-wrap gap-2">
                  {BALL_IN_COURT_OPTIONS.filter(
                    (b) => b !== selectedSubmittal.ballInCourt,
                  ).map((b) => (
                    <button
                      key={b}
                      onClick={() =>
                        updateMutation.mutate({
                          id: selectedSubmittal.id,
                          payload: { ballInCourt: b },
                        })
                      }
                      disabled={updateMutation.isPending}
                      className="px-3 py-1.5 text-[10px] tracking-wider border border-[#1A1A1A] text-[#718096] hover:text-[#A68B5B] hover:border-[#A68B5B]/40 transition-colors disabled:opacity-50 capitalize"
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex justify-between gap-3 px-6 py-4 border-t border-[#1A1A1A]">
              <button
                onClick={() => {
                  if (confirm("Delete this submittal permanently?")) {
                    deleteMutation.mutate(selectedSubmittal.id);
                  }
                }}
                className="flex items-center gap-2 px-3 py-2 text-[10px] uppercase tracking-wider text-[#9E534F] border border-[#9E534F]/30 hover:bg-[#9E534F]/10 transition-colors"
              >
                <Trash2 className="h-3 w-3" />
                Delete
              </button>
              <button
                onClick={() => setSelectedId(null)}
                className="px-5 py-2.5 text-xs text-[#718096] hover:text-white transition-colors uppercase tracking-wider"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Helper components ──────────────────────────────────────────────────────

function MetaItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] text-[#4A5568] uppercase tracking-widest mb-1">
        {label}
      </p>
      <p className="text-sm text-white capitalize">{value}</p>
    </div>
  );
}
