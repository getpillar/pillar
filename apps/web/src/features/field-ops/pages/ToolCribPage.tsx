import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import { useState } from "react";
import {
  Plus,
  X,
  ArrowLeft,
  Package,
  Key,
  Radio,
  HardHat,
  Wrench,
  Clock,
  AlertTriangle,
  CheckCircle,
  RotateCcw,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { toolCribApi } from "@/lib/api";
import { PageHeader, EmptyState, StatusBadge } from "@/components/ui";

const CATEGORIES = [
  { value: "", label: "All" },
  { value: "tool", label: "Tools" },
  { value: "key", label: "Keys" },
  { value: "generator", label: "Generators" },
  { value: "radio", label: "Radios" },
  { value: "ppe", label: "PPE" },
  { value: "other", label: "Other" },
];

const CONDITIONS = ["excellent", "good", "fair", "poor"] as const;

const CATEGORY_ICONS: Record<string, typeof Wrench> = {
  tool: Wrench,
  key: Key,
  generator: Package,
  radio: Radio,
  ppe: HardHat,
  other: Package,
};

const CONDITION_VARIANT: Record<
  string,
  "success" | "warning" | "danger" | "neutral"
> = {
  excellent: "success",
  good: "success",
  fair: "warning",
  poor: "danger",
};

interface ItemForm {
  name: string;
  category: string;
  description: string;
  serialNumber: string;
  quantity: number;
  condition: string;
  storageLocation: string;
  notes: string;
}
const defaultItemForm: ItemForm = {
  name: "",
  category: "tool",
  description: "",
  serialNumber: "",
  quantity: 1,
  condition: "good",
  storageLocation: "",
  notes: "",
};

interface CheckoutForm {
  quantity: number;
  expectedReturnAt: string;
  conditionOut: string;
  notesOut: string;
}
const defaultCheckoutForm: CheckoutForm = {
  quantity: 1,
  expectedReturnAt: "",
  conditionOut: "good",
  notesOut: "",
};

interface ReturnForm {
  checkoutId: string;
  conditionIn: string;
  notesIn: string;
}
const defaultReturnForm: ReturnForm = {
  checkoutId: "",
  conditionIn: "good",
  notesIn: "",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyItem = any;

export function ToolCribPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const qc = useQueryClient();
  const [catFilter, setCatFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<ItemForm>(defaultItemForm);
  const [checkoutItemId, setCheckoutItemId] = useState<string | null>(null);
  const [coForm, setCoForm] = useState<CheckoutForm>(defaultCheckoutForm);
  const [returnItemId, setReturnItemId] = useState<string | null>(null);
  const [retForm, setRetForm] = useState<ReturnForm>(defaultReturnForm);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const qk = ["tool-crib", projectId];
  const { data, isLoading } = useQuery({
    queryKey: qk,
    queryFn: () => toolCribApi.listByProject(projectId!),
    enabled: !!projectId,
  });

  const createMut = useMutation({
    mutationFn: (d: Record<string, unknown>) => toolCribApi.create(d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk });
      setShowCreate(false);
      setForm(defaultItemForm);
    },
  });
  const deleteMut = useMutation({
    mutationFn: (id: string) => toolCribApi.delete(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk }),
  });
  const checkoutMut = useMutation({
    mutationFn: ({ id, d }: { id: string; d: Record<string, unknown> }) =>
      toolCribApi.checkout(id, d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk });
      setCheckoutItemId(null);
      setCoForm(defaultCheckoutForm);
    },
  });
  const returnMut = useMutation({
    mutationFn: ({ id, d }: { id: string; d: Record<string, unknown> }) =>
      toolCribApi.returnItem(id, d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk });
      setReturnItemId(null);
      setRetForm(defaultReturnForm);
    },
  });

  let items: AnyItem[] = (data?.data?.data as AnyItem[]) ?? [];
  if (catFilter) items = items.filter((i: AnyItem) => i.category === catFilter);

  const totalItems = items.length;
  const checkedOutCount = items.filter(
    (i: AnyItem) => i.availableQty < i.quantity,
  ).length;
  const overdueCount = items.reduce(
    (n: number, i: AnyItem) =>
      n +
      (i.checkouts?.filter(
        (c: AnyItem) =>
          !c.returnedAt &&
          c.expectedReturnAt &&
          new Date(c.expectedReturnAt) < new Date(),
      ).length ?? 0),
    0,
  );

  const handleCreate = () => {
    createMut.mutate({
      projectId,
      name: form.name,
      category: form.category,
      description: form.description || undefined,
      serialNumber: form.serialNumber || undefined,
      quantity: form.quantity,
      condition: form.condition,
      storageLocation: form.storageLocation || undefined,
      notes: form.notes || undefined,
    });
  };

  const handleCheckout = () => {
    if (!checkoutItemId) return;
    checkoutMut.mutate({
      id: checkoutItemId,
      d: {
        quantity: coForm.quantity,
        conditionOut: coForm.conditionOut,
        expectedReturnAt: coForm.expectedReturnAt
          ? new Date(coForm.expectedReturnAt).toISOString()
          : undefined,
        notesOut: coForm.notesOut || undefined,
      },
    });
  };

  const handleReturn = () => {
    if (!returnItemId) return;
    returnMut.mutate({
      id: returnItemId,
      d: {
        checkoutId: retForm.checkoutId,
        conditionIn: retForm.conditionIn,
        notesIn: retForm.notesIn || undefined,
      },
    });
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
          <ArrowLeft className="h-4 w-4" /> Back to Project
        </Link>
      </div>

      <PageHeader
        label="Field Operations"
        title="Tool Crib & Key Management"
        description="Checkout system for shared tools, generators, and site keys."
        actions={
          <button
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
          >
            <Plus className="h-4 w-4" /> New Item
          </button>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {[
          { label: "Total Items", value: totalItems, icon: Package },
          { label: "Checked Out", value: checkedOutCount, icon: Clock },
          { label: "Overdue", value: overdueCount, icon: AlertTriangle },
          {
            label: "Available",
            value: items.filter((i: AnyItem) => i.availableQty > 0).length,
            icon: CheckCircle,
          },
        ].map((s) => (
          <div
            key={s.label}
            className="bg-[#0A0A0A] border border-[#1A1A1A] p-4"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 border border-[#2A2A2A] flex items-center justify-center text-[#4A5568]">
                <s.icon className="h-4 w-4" strokeWidth={1.5} />
              </div>
              <div>
                <p className="text-[10px] tracking-[0.15em] text-[#4A5568] uppercase">
                  {s.label}
                </p>
                <p className="text-lg font-medium text-white">{s.value}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Category Filter */}
      <div className="flex gap-1 mb-6 border-b border-[#1A1A1A]">
        {CATEGORIES.map((c) => (
          <button
            key={c.value}
            onClick={() => setCatFilter(c.value)}
            className={`px-4 py-2.5 text-xs font-medium tracking-wide transition-all duration-300 border-b-2 ${catFilter === c.value ? "text-[#A68B5B] border-[#A68B5B]" : "text-[#718096] border-transparent hover:text-white"}`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Items List */}
      {items.length === 0 ? (
        <EmptyState
          icon={
            <Package className="h-6 w-6 text-[#4A5568]" strokeWidth={1.5} />
          }
          title="No items found"
          description="Add tools, keys, and equipment to your project's tool crib."
          action={
            <button
              onClick={() => setShowCreate(true)}
              className="px-5 py-2.5 border border-[#A68B5B] text-[#A68B5B] text-xs font-medium tracking-[0.1em] uppercase hover:bg-[#A68B5B] hover:text-[#0A0A0A] transition-all duration-500"
            >
              New Item
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((item: AnyItem) => {
            const CatIcon = CATEGORY_ICONS[item.category] || Package;
            const activeCheckouts: AnyItem[] = item.checkouts ?? [];
            const isExpanded = expandedId === item.id;
            const hasOverdue = activeCheckouts.some(
              (c: AnyItem) =>
                c.expectedReturnAt && new Date(c.expectedReturnAt) < new Date(),
            );
            return (
              <div
                key={item.id}
                className={`bg-[#0A0A0A] border ${hasOverdue ? "border-[#9E534F]/40" : "border-[#1A1A1A]"} hover:border-[#2A2A2A] transition-colors`}
              >
                <div className="p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-4 flex-1">
                      <div className="w-10 h-10 border border-[#2A2A2A] flex items-center justify-center text-[#4A5568] flex-shrink-0">
                        <CatIcon className="h-5 w-5" strokeWidth={1.5} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-3 mb-1">
                          <span className="text-[10px] text-[#4A5568] font-mono">
                            {item.itemNumber}
                          </span>
                          <StatusBadge
                            variant={
                              CONDITION_VARIANT[item.condition] ?? "neutral"
                            }
                            label={item.condition}
                          />
                          <span className="text-[10px] text-[#4A5568] uppercase tracking-wider">
                            {item.category}
                          </span>
                        </div>
                        <h3 className="text-sm font-medium text-white">
                          {item.name}
                        </h3>
                        <div className="flex flex-wrap gap-4 text-xs text-[#718096] mt-2">
                          <span>
                            Qty:{" "}
                            <span
                              className={
                                item.availableQty === 0
                                  ? "text-[#9E534F]"
                                  : "text-white"
                              }
                            >
                              {item.availableQty}
                            </span>
                            /{item.quantity}
                          </span>
                          {item.serialNumber && (
                            <span>S/N: {item.serialNumber}</span>
                          )}
                          {item.storageLocation && (
                            <span>📍 {item.storageLocation}</span>
                          )}
                          {activeCheckouts.length > 0 && (
                            <span className="text-[#A68B5B]">
                              {activeCheckouts.length} active checkout(s)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {item.availableQty > 0 && (
                        <button
                          onClick={() => {
                            setCheckoutItemId(item.id);
                            setCoForm({ ...defaultCheckoutForm, quantity: 1 });
                          }}
                          className="px-3 py-1.5 text-[10px] uppercase tracking-wider text-[#A68B5B] border border-[#A68B5B]/30 hover:bg-[#A68B5B]/10 transition-colors"
                        >
                          Checkout
                        </button>
                      )}
                      {activeCheckouts.length > 0 && (
                        <button
                          onClick={() => {
                            setReturnItemId(item.id);
                            setRetForm({
                              ...defaultReturnForm,
                              checkoutId: activeCheckouts[0]?.id ?? "",
                            });
                          }}
                          className="px-3 py-1.5 text-[10px] uppercase tracking-wider text-[#4A9079] border border-[#4A9079]/30 hover:bg-[#4A9079]/10 transition-colors"
                        >
                          <RotateCcw className="h-3 w-3 inline mr-1" />
                          Return
                        </button>
                      )}
                      <button
                        onClick={() =>
                          setExpandedId(isExpanded ? null : item.id)
                        }
                        className="p-1.5 text-[#4A5568] hover:text-white transition-colors"
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Expanded: active checkouts */}
                {isExpanded && (
                  <div className="border-t border-[#1A1A1A] px-5 py-4">
                    {item.description && (
                      <p className="text-xs text-[#E1E1E1] mb-3">
                        {item.description}
                      </p>
                    )}
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-[10px] uppercase tracking-wider text-[#4A5568]">
                        Active Checkouts
                      </h4>
                      <button
                        onClick={() => {
                          if (confirm("Delete this item?"))
                            deleteMut.mutate(item.id);
                        }}
                        className="text-[10px] uppercase tracking-wider text-[#9E534F] hover:text-[#D4796E] transition-colors"
                      >
                        Delete Item
                      </button>
                    </div>
                    {activeCheckouts.length === 0 ? (
                      <p className="text-xs text-[#4A5568]">
                        No active checkouts
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {activeCheckouts.map((co: AnyItem) => {
                          const overdue =
                            co.expectedReturnAt &&
                            new Date(co.expectedReturnAt) < new Date();
                          return (
                            <div
                              key={co.id}
                              className={`flex items-center justify-between p-3 border ${overdue ? "border-[#9E534F]/30 bg-[#9E534F]/5" : "border-[#1A1A1A]"}`}
                            >
                              <div className="text-xs">
                                <span className="text-white">
                                  {co.checkedOutBy?.name ?? "Unknown"}
                                </span>
                                <span className="text-[#4A5568] mx-2">·</span>
                                <span className="text-[#718096]">
                                  Qty: {co.quantity}
                                </span>
                                <span className="text-[#4A5568] mx-2">·</span>
                                <span className="text-[#718096]">
                                  {new Date(
                                    co.checkedOutAt,
                                  ).toLocaleDateString()}
                                </span>
                                {co.expectedReturnAt && (
                                  <span
                                    className={`ml-2 ${overdue ? "text-[#9E534F]" : "text-[#718096]"}`}
                                  >
                                    Due:{" "}
                                    {new Date(
                                      co.expectedReturnAt,
                                    ).toLocaleDateString()}{" "}
                                    {overdue && "⚠ OVERDUE"}
                                  </span>
                                )}
                              </div>
                              <button
                                onClick={() => {
                                  setReturnItemId(item.id);
                                  setRetForm({
                                    checkoutId: co.id,
                                    conditionIn: co.conditionOut,
                                    notesIn: "",
                                  });
                                }}
                                className="px-2 py-1 text-[10px] uppercase tracking-wider text-[#4A9079] border border-[#4A9079]/30 hover:bg-[#4A9079]/10 transition-colors"
                              >
                                Return
                              </button>
                            </div>
                          );
                        })}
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
        <Modal title="New Tool Crib Item" onClose={() => setShowCreate(false)}>
          <div className="space-y-5">
            <Field label="Item Name *">
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g., DeWalt 20V Drill"
                className="modal-input"
              />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Category">
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value })
                  }
                  className="modal-input"
                >
                  {CATEGORIES.filter((c) => c.value).map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Condition">
                <select
                  value={form.condition}
                  onChange={(e) =>
                    setForm({ ...form, condition: e.target.value })
                  }
                  className="modal-input"
                >
                  {CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {c.charAt(0).toUpperCase() + c.slice(1)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Quantity">
                <input
                  type="number"
                  min={1}
                  value={form.quantity}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      quantity: parseInt(e.target.value) || 1,
                    })
                  }
                  className="modal-input"
                />
              </Field>
              <Field label="Serial Number">
                <input
                  type="text"
                  value={form.serialNumber}
                  onChange={(e) =>
                    setForm({ ...form, serialNumber: e.target.value })
                  }
                  placeholder="Optional"
                  className="modal-input"
                />
              </Field>
            </div>
            <Field label="Storage Location">
              <input
                type="text"
                value={form.storageLocation}
                onChange={(e) =>
                  setForm({ ...form, storageLocation: e.target.value })
                }
                placeholder="e.g., Tool trailer #2"
                className="modal-input"
              />
            </Field>
            <Field label="Description">
              <textarea
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                rows={2}
                placeholder="Optional details..."
                className="modal-input resize-none"
              />
            </Field>
            <Field label="Notes">
              <textarea
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                rows={2}
                placeholder="Internal notes..."
                className="modal-input resize-none"
              />
            </Field>
          </div>
          <ModalFooter
            onCancel={() => setShowCreate(false)}
            onSubmit={handleCreate}
            disabled={!form.name || createMut.isPending}
            label={createMut.isPending ? "Saving..." : "Save Item"}
          />
        </Modal>
      )}

      {/* Checkout Modal */}
      {checkoutItemId && (
        <Modal title="Checkout Item" onClose={() => setCheckoutItemId(null)}>
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <Field label="Quantity">
                <input
                  type="number"
                  min={1}
                  value={coForm.quantity}
                  onChange={(e) =>
                    setCoForm({
                      ...coForm,
                      quantity: parseInt(e.target.value) || 1,
                    })
                  }
                  className="modal-input"
                />
              </Field>
              <Field label="Condition Out">
                <select
                  value={coForm.conditionOut}
                  onChange={(e) =>
                    setCoForm({ ...coForm, conditionOut: e.target.value })
                  }
                  className="modal-input"
                >
                  {CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {c.charAt(0).toUpperCase() + c.slice(1)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Expected Return Date">
              <input
                type="date"
                value={coForm.expectedReturnAt}
                onChange={(e) =>
                  setCoForm({ ...coForm, expectedReturnAt: e.target.value })
                }
                className="modal-input"
              />
            </Field>
            <Field label="Notes">
              <textarea
                value={coForm.notesOut}
                onChange={(e) =>
                  setCoForm({ ...coForm, notesOut: e.target.value })
                }
                rows={2}
                placeholder="Checkout notes..."
                className="modal-input resize-none"
              />
            </Field>
          </div>
          <ModalFooter
            onCancel={() => setCheckoutItemId(null)}
            onSubmit={handleCheckout}
            disabled={checkoutMut.isPending}
            label={checkoutMut.isPending ? "Processing..." : "Checkout"}
          />
        </Modal>
      )}

      {/* Return Modal */}
      {returnItemId && (
        <Modal title="Return Item" onClose={() => setReturnItemId(null)}>
          <div className="space-y-5">
            <Field label="Condition on Return">
              <select
                value={retForm.conditionIn}
                onChange={(e) =>
                  setRetForm({ ...retForm, conditionIn: e.target.value })
                }
                className="modal-input"
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {c.charAt(0).toUpperCase() + c.slice(1)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Return Notes">
              <textarea
                value={retForm.notesIn}
                onChange={(e) =>
                  setRetForm({ ...retForm, notesIn: e.target.value })
                }
                rows={2}
                placeholder="Any damage or remarks..."
                className="modal-input resize-none"
              />
            </Field>
          </div>
          <ModalFooter
            onCancel={() => setReturnItemId(null)}
            onSubmit={handleReturn}
            disabled={!retForm.checkoutId || returnMut.isPending}
            label={returnMut.isPending ? "Processing..." : "Return Item"}
          />
        </Modal>
      )}

      <style>{`
        .modal-input {
          width: 100%;
          padding: 0.625rem 1rem;
          background: #111111;
          border: 1px solid #1A1A1A;
          color: white;
          font-size: 0.875rem;
          transition: border-color 0.2s;
        }
        .modal-input::placeholder { color: #4A5568; }
        .modal-input:focus { outline: none; border-color: #A68B5B; }
      `}</style>
    </div>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-[#0A0A0A] border border-[#1A1A1A] w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1A1A1A]">
          <h2 className="text-white font-medium">{title}</h2>
          <button
            onClick={onClose}
            className="text-[#4A5568] hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-xs text-[#718096] uppercase tracking-wider mb-2">
        {label}
      </label>
      {children}
    </div>
  );
}

function ModalFooter({
  onCancel,
  onSubmit,
  disabled,
  label,
}: {
  onCancel: () => void;
  onSubmit: () => void;
  disabled: boolean;
  label: string;
}) {
  return (
    <div className="flex justify-end gap-3 mt-6">
      <button
        onClick={onCancel}
        className="px-5 py-2.5 text-xs text-[#718096] hover:text-white transition-colors uppercase tracking-wider"
      >
        Cancel
      </button>
      <button
        onClick={onSubmit}
        disabled={disabled}
        className="px-5 py-2.5 bg-[#A68B5B] text-[#0A0A0A] text-xs font-medium uppercase tracking-wider hover:bg-[#B89C6C] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {label}
      </button>
    </div>
  );
}
