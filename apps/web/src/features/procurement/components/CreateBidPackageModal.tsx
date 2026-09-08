import { useState } from "react";
import { X, Plus, Trash2, Calendar, AlertCircle, Package } from "lucide-react";
import { toast } from "sonner";
import {
  useCreateBidPackage,
  type CreateBidPackageItemInput,
  type BidPackage,
} from "@/lib/api/bidding.api";

export interface CreateBidPackageModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  onSuccess?: (pkg: BidPackage) => void;
}

interface ItemDraft {
  id: string;
  description: string;
  estimatedQuantity: string;
  unit: string;
}

const createInitialItem = (): ItemDraft => ({
  id: "item-1",
  description: "",
  estimatedQuantity: "",
  unit: "",
});

export function CreateBidPackageModal({
  isOpen,
  onClose,
  projectId,
  onSuccess,
}: CreateBidPackageModalProps) {
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [scopeOfWork, setScopeOfWork] = useState("");
  const [items, setItems] = useState<ItemDraft[]>([createInitialItem()]);
  const [validationError, setValidationError] = useState<string | null>(null);

  const createBidPackageMutation = useCreateBidPackage();

  if (!isOpen) return null;

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `item-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        description: "",
        estimatedQuantity: "",
        unit: "",
      },
    ]);
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleItemChange = (
    id: string,
    field: keyof Omit<ItemDraft, "id">,
    value: string,
  ) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)),
    );
  };

  const resetForm = () => {
    setTitle("");
    setDueDate("");
    setScopeOfWork("");
    setItems([createInitialItem()]);
    setValidationError(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setValidationError("Package title is required.");
      return;
    }

    if (items.length === 0) {
      setValidationError("At least one line item is required.");
      return;
    }

    for (const [index, item] of items.entries()) {
      if (!item.description.trim()) {
        setValidationError(`Line item #${index + 1} must have a description.`);
        return;
      }
      if (item.estimatedQuantity !== "") {
        const qty = Number(item.estimatedQuantity);
        if (isNaN(qty) || qty < 0) {
          setValidationError(
            `Line item #${index + 1} estimated quantity must be a non-negative number.`,
          );
          return;
        }
      }
    }

    const formattedItems: CreateBidPackageItemInput[] = items.map((i) => ({
      description: i.description.trim(),
      estimatedQuantity:
        i.estimatedQuantity !== "" ? Number(i.estimatedQuantity) : undefined,
      unit: i.unit.trim() || undefined,
    }));

    try {
      const createdPkg = await createBidPackageMutation.mutateAsync({
        projectId,
        title: trimmedTitle,
        scopeOfWork: scopeOfWork.trim() || undefined,
        dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
        items: formattedItems,
      });

      toast.success("Bid package created successfully");
      resetForm();
      onSuccess?.(createdPkg);
      onClose();
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error
          ? err.message
          : "Failed to create bid package. Please check inputs.";
      setValidationError(errorMsg);
      toast.error(errorMsg);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className="relative w-full max-w-2xl rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] p-6 shadow-2xl space-y-6 max-h-[90vh] flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[#1A1A1A] pb-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[#A68B5B]/10 text-[#A68B5B] border border-[#A68B5B]/20">
              <Package className="h-5 w-5" />
            </div>
            <div>
              <span className="text-[10px] tracking-[0.2em] font-bold text-[#A68B5B] uppercase block">
                Procurement &amp; Bidding
              </span>
              <h2 id="modal-title" className="text-xl font-medium text-white">
                Create Bid Package
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-[#718096] hover:text-white hover:bg-white/[0.04] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Validation Alert */}
        {validationError && (
          <div
            role="alert"
            className="flex items-center gap-2 p-3 rounded bg-red-950/20 border border-red-800/40 text-red-400 text-sm shrink-0"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Form Content */}
        <form
          noValidate
          onSubmit={handleSubmit}
          className="flex flex-col flex-1 overflow-hidden space-y-5"
        >
          <div className="space-y-4 overflow-y-auto pr-1 flex-1">
            {/* Package Title & Due Date */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label
                  htmlFor="bid-pkg-title"
                  className="block text-xs font-semibold text-[#A0AEC0] uppercase tracking-wider mb-1.5"
                >
                  Package Title *
                </label>
                <input
                  id="bid-pkg-title"
                  type="text"
                  required
                  placeholder="e.g. Division 03 - Concrete Works"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-[#111111] border border-[#1A1A1A] rounded-lg text-white placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="bid-pkg-due-date"
                  className="block text-xs font-semibold text-[#A0AEC0] uppercase tracking-wider mb-1.5"
                >
                  Due Date
                </label>
                <div className="relative">
                  <input
                    id="bid-pkg-due-date"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full pl-3 pr-2 py-2 bg-[#111111] border border-[#1A1A1A] rounded-lg text-white focus:outline-none focus:border-[#A68B5B] transition-colors text-sm [color-scheme:dark]"
                  />
                  <Calendar className="absolute right-3 top-2.5 h-4 w-4 text-[#718096] pointer-events-none" />
                </div>
              </div>
            </div>

            {/* Scope of Work */}
            <div>
              <label
                htmlFor="bid-pkg-scope"
                className="block text-xs font-semibold text-[#A0AEC0] uppercase tracking-wider mb-1.5"
              >
                Scope of Work / Instructions
              </label>
              <textarea
                id="bid-pkg-scope"
                rows={3}
                placeholder="Detail the scope of work, project specifications, submission requirements, and site access notes..."
                value={scopeOfWork}
                onChange={(e) => setScopeOfWork(e.target.value)}
                className="w-full px-3 py-2 bg-[#111111] border border-[#1A1A1A] rounded-lg text-white placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors resize-none text-sm"
              />
            </div>

            {/* Line Items Section */}
            <div className="space-y-3 pt-2 border-t border-[#1A1A1A]">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Line Items *
                  </h3>
                  <p className="text-xs text-[#718096]">
                    Specify bill of quantities or scope line items for bidding
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#141414] hover:bg-[#1A1A1A] border border-[#262626] rounded-lg text-xs font-semibold text-[#A68B5B] hover:text-[#b89d6c] transition-all"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Line Item
                </button>
              </div>

              <div className="space-y-2">
                {items.map((item, index) => (
                  <div
                    key={item.id}
                    className="p-3 bg-[#111111] border border-[#1A1A1A] rounded-lg flex flex-col md:flex-row items-start md:items-center gap-3 group hover:border-[#262626] transition-colors"
                  >
                    <div className="flex-1 w-full">
                      <label className="sr-only">Description</label>
                      <input
                        type="text"
                        placeholder={`Item #${index + 1} Description *`}
                        value={item.description}
                        onChange={(e) =>
                          handleItemChange(
                            item.id,
                            "description",
                            e.target.value,
                          )
                        }
                        className="w-full px-3 py-1.5 bg-[#0A0A0A] border border-[#1A1A1A] rounded text-sm text-white placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                        required
                      />
                    </div>
                    <div className="flex items-center gap-2 w-full md:w-auto">
                      <div className="w-28">
                        <label className="sr-only">Est. Quantity</label>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          placeholder="Quantity"
                          value={item.estimatedQuantity}
                          onChange={(e) =>
                            handleItemChange(
                              item.id,
                              "estimatedQuantity",
                              e.target.value,
                            )
                          }
                          className="w-full px-3 py-1.5 bg-[#0A0A0A] border border-[#1A1A1A] rounded text-sm text-white placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                        />
                      </div>
                      <div className="w-24">
                        <label className="sr-only">Unit</label>
                        <input
                          type="text"
                          placeholder="Unit (e.g. sq ft)"
                          value={item.unit}
                          onChange={(e) =>
                            handleItemChange(item.id, "unit", e.target.value)
                          }
                          className="w-full px-3 py-1.5 bg-[#0A0A0A] border border-[#1A1A1A] rounded text-sm text-white placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={items.length <= 1}
                        onClick={() => handleRemoveItem(item.id)}
                        aria-label={`Remove line item ${index + 1}`}
                        className="p-2 text-[#718096] hover:text-rose-400 hover:bg-rose-950/20 disabled:opacity-30 disabled:hover:text-[#718096] disabled:hover:bg-transparent rounded transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#1A1A1A] shrink-0">
            <button
              type="button"
              onClick={handleClose}
              disabled={createBidPackageMutation.isPending}
              className="px-4 py-2 text-sm font-medium text-[#718096] hover:text-white bg-[#111111] hover:bg-[#161616] border border-[#1A1A1A] rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createBidPackageMutation.isPending}
              className="px-5 py-2 text-sm font-semibold text-black bg-[#A68B5B] hover:bg-[#b89d6c] rounded-lg shadow-sm transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {createBidPackageMutation.isPending
                ? "Creating..."
                : "Create Bid Package"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
