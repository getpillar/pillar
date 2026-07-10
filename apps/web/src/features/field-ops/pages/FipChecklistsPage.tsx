import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import { useState } from "react";
import {
  ClipboardCheck,
  Plus,
  X,
  ArrowLeft,
  Trash2,
  CheckCircle,
  XCircle,
  Clock,
  MapPin,
  FileText,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { fipChecklistApi } from "@/lib/api";
import { PageHeader, EmptyState, StatusBadge } from "@/components/ui";

const FIP_TRADES = [
  "framing",
  "electrical",
  "plumbing",
  "hvac",
  "drywall",
  "concrete",
  "roofing",
  "masonry",
  "painting",
  "flooring",
  "fire_protection",
  "other",
];

const FILTER_TABS = [
  { value: "", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "in_progress", label: "In Progress" },
  { value: "passed", label: "Passed" },
  { value: "failed", label: "Failed" },
  { value: "needs_correction", label: "Needs Correction" },
];

const STATUS_VARIANT: Record<
  string,
  "success" | "warning" | "danger" | "neutral"
> = {
  draft: "neutral",
  in_progress: "warning",
  passed: "success",
  failed: "danger",
  needs_correction: "danger",
};

interface FipChecklistItem {
  id: string;
  title: string;
  description: string | null;
  result: "pass" | "fail" | "na" | "pending";
}

interface CreateFormItem {
  title: string;
  description: string;
}

interface CreateForm {
  title: string;
  trade: string;
  location: string;
  drawingRef: string;
  specSection: string;
  notes: string;
  items: CreateFormItem[];
}

const defaultForm: CreateForm = {
  title: "",
  trade: "framing",
  location: "",
  drawingRef: "",
  specSection: "",
  notes: "",
  items: [{ title: "", description: "" }],
};

export function FipChecklistsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<CreateForm>(defaultForm);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const qk = ["fip-checklists", projectId];

  const { data, isLoading } = useQuery({
    queryKey: [...qk, filter],
    queryFn: () =>
      fipChecklistApi.listByProject(projectId!, { status: filter }),
    enabled: !!projectId,
  });

  const { data: summaryData } = useQuery({
    queryKey: [...qk, "summary"],
    queryFn: () => fipChecklistApi.summary(projectId!),
    enabled: !!projectId,
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      fipChecklistApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
      setShowCreate(false);
      setForm(defaultForm);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => fipChecklistApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
    },
  });

  const updateItemMutation = useMutation({
    mutationFn: ({
      checklistId,
      itemId,
      result,
    }: {
      checklistId: string;
      itemId: string;
      result: string;
    }) => fipChecklistApi.updateItem(checklistId, itemId, { result }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
    },
  });

  const completeMutation = useMutation({
    mutationFn: (id: string) => fipChecklistApi.complete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const checklists = (data?.data?.data as any[]) ?? [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const summary = (summaryData?.data?.data as any) ?? null;

  const handleCreate = () => {
    // Filter out empty items
    const validItems = form.items.filter((i) => i.title.trim() !== "");

    createMutation.mutate({
      projectId,
      title: form.title,
      trade: form.trade,
      location: form.location || undefined,
      drawingRef: form.drawingRef || undefined,
      specSection: form.specSection || undefined,
      notes: form.notes || undefined,
      items: validItems,
    });
  };

  const addItem = () => {
    setForm({
      ...form,
      items: [...form.items, { title: "", description: "" }],
    });
  };

  const updateItem = (
    index: number,
    field: keyof CreateFormItem,
    value: string,
  ) => {
    const newItems = [...form.items];
    // eslint-disable-next-line security/detect-object-injection
    newItems[index][field] = value;
    setForm({ ...form, items: newItems });
  };

  const removeItem = (index: number) => {
    const newItems = form.items.filter((_, i) => i !== index);
    if (newItems.length === 0) newItems.push({ title: "", description: "" });
    setForm({ ...form, items: newItems });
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
        label="Quality Assurance"
        title="First-In-Place Checklists"
        description="Inspect and approve the first execution of repetitive tasks before full-scale production."
        actions={
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
          >
            <Plus className="h-4 w-4" />
            New Checklist
          </button>
        }
      />

      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <SummaryCard
            icon={ClipboardCheck}
            label="Total FIPs"
            value={String(summary.total)}
          />
          <SummaryCard
            icon={CheckCircle}
            label="Passed"
            value={String(summary.passed)}
            accent="success"
          />
          <SummaryCard
            icon={XCircle}
            label="Failed"
            value={String(summary.failed)}
            accent="danger"
          />
          <SummaryCard
            icon={Clock}
            label="In Progress / Draft"
            value={String(summary.inProgress + summary.draft)}
            accent="warning"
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

      {/* Checklists List */}
      {checklists.length === 0 ? (
        <EmptyState
          icon={
            <ClipboardCheck
              className="h-6 w-6 text-[#4A5568]"
              strokeWidth={1.5}
            />
          }
          title="No FIP checklists found"
          description="Create your first First-In-Place checklist to establish quality standards."
          action={
            <button
              onClick={() => setShowCreate(true)}
              className="px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
            >
              New Checklist
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {checklists.map((checklist) => {
            const isExpanded = expandedId === checklist.id;
            const isCompleteable =
              checklist.stats.pending === 0 &&
              (checklist.status === "draft" ||
                checklist.status === "in_progress");

            return (
              <div
                key={checklist.id}
                className="bg-[#0A0A0A] border border-[#1A1A1A] transition-colors overflow-hidden"
              >
                {/* Header Row (Clickable to expand) */}
                <div
                  className="p-5 flex items-start justify-between gap-4 cursor-pointer hover:bg-[#111111]"
                  onClick={() =>
                    setExpandedId(isExpanded ? null : checklist.id)
                  }
                >
                  <div className="flex items-start gap-4 flex-1">
                    <div className="mt-0.5">
                      {checklist.status === "passed" ? (
                        <CheckCircle className="h-4 w-4 text-[#4A9079]" />
                      ) : checklist.status === "failed" ? (
                        <XCircle className="h-4 w-4 text-[#9E534F]" />
                      ) : (
                        <Clock className="h-4 w-4 text-[#A68B5B]" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-1">
                        <span className="text-[10px] text-[#4A5568] font-mono">
                          {checklist.checklistNumber}
                        </span>
                        <StatusBadge
                          variant={
                            STATUS_VARIANT[checklist.status] ?? "neutral"
                          }
                          label={formatLabel(checklist.status)}
                        />
                        <span className="text-[10px] text-[#4A5568] px-2 py-0.5 border border-[#1A1A1A]">
                          {formatLabel(checklist.trade).toUpperCase()}
                        </span>
                      </div>

                      <h3 className="text-white font-medium mt-1 mb-2">
                        {checklist.title}
                      </h3>

                      <div className="flex flex-wrap gap-4 text-xs text-[#718096]">
                        <span className="flex items-center gap-1.5">
                          <ClipboardCheck className="h-3 w-3" />
                          {checklist.stats.passed} / {checklist.stats.total}{" "}
                          Passed
                        </span>
                        {checklist.stats.failed > 0 && (
                          <span className="flex items-center gap-1.5 text-[#9E534F]">
                            <AlertTriangle className="h-3 w-3" />
                            {checklist.stats.failed} Failed
                          </span>
                        )}
                        {checklist.location && (
                          <span className="flex items-center gap-1.5">
                            <MapPin className="h-3 w-3" />
                            {checklist.location}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm("Delete this checklist?")) {
                          deleteMutation.mutate(checklist.id);
                        }
                      }}
                      className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#9E534F] border border-[#9E534F]/30 hover:bg-[#9E534F]/10 transition-colors"
                    >
                      Delete
                    </button>
                    {isExpanded ? (
                      <ChevronUp className="h-5 w-5 text-[#4A5568]" />
                    ) : (
                      <ChevronDown className="h-5 w-5 text-[#4A5568]" />
                    )}
                  </div>
                </div>

                {/* Expanded Items Detail View */}
                {isExpanded && (
                  <div className="border-t border-[#1A1A1A] bg-[#111111]/50 p-5">
                    {/* Metadata */}
                    <div className="flex flex-wrap gap-6 mb-6 text-xs text-[#718096] bg-[#0A0A0A] p-4 border border-[#1A1A1A]">
                      {checklist.drawingRef && (
                        <div>
                          <span className="uppercase tracking-wider opacity-70 block mb-1 text-[10px]">
                            Drawing Ref
                          </span>
                          <span className="text-[#E1E1E1]">
                            {checklist.drawingRef}
                          </span>
                        </div>
                      )}
                      {checklist.specSection && (
                        <div>
                          <span className="uppercase tracking-wider opacity-70 block mb-1 text-[10px]">
                            Spec Section
                          </span>
                          <span className="text-[#E1E1E1]">
                            {checklist.specSection}
                          </span>
                        </div>
                      )}
                      <div>
                        <span className="uppercase tracking-wider opacity-70 block mb-1 text-[10px]">
                          Created By
                        </span>
                        <span className="text-[#E1E1E1]">
                          {checklist.creator.name}
                        </span>
                      </div>
                      {checklist.inspectedAt && checklist.inspector && (
                        <div>
                          <span className="uppercase tracking-wider opacity-70 block mb-1 text-[10px]">
                            Inspected On
                          </span>
                          <span className="text-[#E1E1E1]">
                            {new Date(
                              checklist.inspectedAt,
                            ).toLocaleDateString()}{" "}
                            by {checklist.inspector.name}
                          </span>
                        </div>
                      )}
                    </div>

                    <h4 className="text-sm font-medium text-white mb-3">
                      Inspection Items
                    </h4>
                    <div className="space-y-2">
                      {checklist.items?.map((item: FipChecklistItem) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between p-3 border border-[#1A1A1A] bg-[#0A0A0A]"
                        >
                          <div className="flex-1">
                            <p className="text-sm text-[#E1E1E1]">
                              {item.title}
                            </p>
                            {item.description && (
                              <p className="text-xs text-[#718096] mt-1">
                                {item.description}
                              </p>
                            )}
                          </div>

                          {/* Item Actions */}
                          <div className="flex items-center gap-1 ml-4 bg-[#111111] p-1 border border-[#1A1A1A]">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                updateItemMutation.mutate({
                                  checklistId: checklist.id,
                                  itemId: item.id,
                                  result: "pass",
                                });
                              }}
                              className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                                item.result === "pass"
                                  ? "bg-[#4A9079] text-black"
                                  : "text-[#718096] hover:text-[#4A9079]"
                              }`}
                            >
                              Pass
                            </button>
                            <div className="w-px h-4 bg-[#2A2A2A]" />
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                updateItemMutation.mutate({
                                  checklistId: checklist.id,
                                  itemId: item.id,
                                  result: "fail",
                                });
                              }}
                              className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                                item.result === "fail"
                                  ? "bg-[#9E534F] text-white"
                                  : "text-[#718096] hover:text-[#9E534F]"
                              }`}
                            >
                              Fail
                            </button>
                            <div className="w-px h-4 bg-[#2A2A2A]" />
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                updateItemMutation.mutate({
                                  checklistId: checklist.id,
                                  itemId: item.id,
                                  result: "na",
                                });
                              }}
                              className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                                item.result === "na"
                                  ? "bg-[#4A5568] text-white"
                                  : "text-[#718096] hover:text-white"
                              }`}
                            >
                              N/A
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Complete Button */}
                    {isCompleteable && (
                      <div className="mt-6 flex justify-end">
                        <button
                          onClick={() => completeMutation.mutate(checklist.id)}
                          className="px-6 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider hover:bg-[#B89C6C] transition-colors"
                        >
                          Complete Inspection
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-3xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#1A1A1A] shrink-0">
              <h2 className="text-white font-medium">
                New First-In-Place Checklist
              </h2>
              <button
                onClick={() => setShowCreate(false)}
                className="text-[#4A5568] hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              <div className="space-y-6">
                {/* Metadata Section */}
                <div>
                  <h3 className="text-xs font-medium text-[#A68B5B] uppercase tracking-wider mb-4 flex items-center gap-2">
                    <FileText className="h-4 w-4" />
                    Checklist Details
                  </h3>

                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                        Title *
                      </label>
                      <input
                        type="text"
                        value={form.title}
                        onChange={(e) =>
                          setForm({ ...form, title: e.target.value })
                        }
                        placeholder="e.g., Framing Mockup Room 205"
                        className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                          Trade *
                        </label>
                        <select
                          value={form.trade}
                          onChange={(e) =>
                            setForm({ ...form, trade: e.target.value })
                          }
                          className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                        >
                          {FIP_TRADES.map((t) => (
                            <option key={t} value={t}>
                              {formatLabel(t).toUpperCase()}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                          Location
                        </label>
                        <input
                          type="text"
                          value={form.location}
                          onChange={(e) =>
                            setForm({ ...form, location: e.target.value })
                          }
                          placeholder="e.g., Level 2, Northeast Corner"
                          className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
                          Drawing Reference
                        </label>
                        <input
                          type="text"
                          value={form.drawingRef}
                          onChange={(e) =>
                            setForm({ ...form, drawingRef: e.target.value })
                          }
                          placeholder="e.g., A-102"
                          className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                        />
                      </div>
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
                          placeholder="e.g., 09 29 00"
                          className="w-full px-4 py-2.5 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <hr className="border-[#1A1A1A]" />

                {/* Items Section */}
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-xs font-medium text-[#A68B5B] uppercase tracking-wider flex items-center gap-2">
                      <ClipboardCheck className="h-4 w-4" />
                      Inspection Items *
                    </h3>
                    <button
                      onClick={addItem}
                      className="text-xs text-[#A68B5B] hover:text-[#B89C6C] transition-colors flex items-center gap-1"
                    >
                      <Plus className="h-3 w-3" /> Add Item
                    </button>
                  </div>

                  <div className="space-y-3">
                    {form.items.map((item, index) => (
                      <div key={index} className="flex gap-3 items-start">
                        <div className="flex-1 space-y-2">
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) =>
                              updateItem(index, "title", e.target.value)
                            }
                            placeholder={`Item ${index + 1} requirement...`}
                            className="w-full px-4 py-2 bg-[#111111] border border-[#1A1A1A] text-white text-sm focus:outline-none focus:border-[#A68B5B] transition-colors"
                          />
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) =>
                              updateItem(index, "description", e.target.value)
                            }
                            placeholder="Optional acceptance criteria..."
                            className="w-full px-4 py-2 bg-[#111111] border border-[#1A1A1A] text-[#718096] text-xs focus:outline-none focus:border-[#A68B5B] transition-colors"
                          />
                        </div>
                        <button
                          onClick={() => removeItem(index)}
                          className="p-2 text-[#4A5568] hover:text-[#9E534F] transition-colors mt-0.5"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 px-6 py-4 border-t border-[#1A1A1A] shrink-0">
              <button
                onClick={() => setShowCreate(false)}
                className="px-5 py-2.5 text-xs text-[#718096] hover:text-white transition-colors uppercase tracking-wider"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={
                  !form.title ||
                  !form.items[0].title ||
                  createMutation.isPending
                }
                className="px-5 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider hover:bg-[#B89C6C] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {createMutation.isPending ? "Creating..." : "Create Checklist"}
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
  accent = "neutral",
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  accent?: "success" | "warning" | "danger" | "neutral";
}) {
  const accentColors = {
    success: "border-[#4A9079] text-[#4A9079]",
    warning: "border-[#A68B5B] text-[#A68B5B]",
    danger: "border-[#9E534F] text-[#9E534F]",
    neutral: "border-[#2A2A2A] text-[#4A5568]",
  };

  return (
    <div className="bg-[#0A0A0A] border border-[#1A1A1A] p-5">
      <div className="flex items-center gap-3">
        <div
          // eslint-disable-next-line security/detect-object-injection
          className={`w-10 h-10 border flex items-center justify-center ${accentColors[accent]}`}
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
