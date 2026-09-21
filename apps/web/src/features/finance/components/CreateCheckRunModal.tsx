import { useState, useId } from "react";
import {
  X,
  FileCheck,
  AlertCircle,
  AlertTriangle,
  CheckSquare,
  Square,
} from "lucide-react";
import type { PendingPayable, PaymentMethod } from "@pillar/shared";

interface CreateCheckRunModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (params: {
    title: string;
    runDate: string;
    paymentMethod: PaymentMethod;
    bankAccount?: string;
    notes?: string;
    selectedPayables: PendingPayable[];
  }) => Promise<unknown> | void;
  pendingPayables: PendingPayable[];
  initialSelectedPayableIds?: string[];
  isSubmitting?: boolean;
  hasActiveDraft?: boolean;
  activeDraftRunNumber?: string;
}

const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "check", label: "Paper Check" },
  { value: "ach", label: "ACH Direct Deposit" },
  { value: "wire_transfer", label: "Wire Transfer" },
];

function formatCurrency(amount: number | string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Number(amount));
}

export function CreateCheckRunModal({
  isOpen,
  onClose,
  onSubmit,
  pendingPayables,
  initialSelectedPayableIds = [],
  isSubmitting = false,
  hasActiveDraft = false,
  activeDraftRunNumber,
}: CreateCheckRunModalProps) {
  const formId = useId();
  const todayStr = new Date().toISOString().split("T")[0];

  const [title, setTitle] = useState<string>(
    `AP Run - ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`,
  );
  const [runDate, setRunDate] = useState<string>(todayStr);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("check");
  const [notes, setNotes] = useState<string>("");
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialSelectedPayableIds !== undefined
      ? initialSelectedPayableIds
      : pendingPayables.map((p) => p.sourceId),
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  if (!isOpen) return null;

  const toggleSelectPayable = (sourceId: string) => {
    setSelectedIds((prev) =>
      prev.includes(sourceId)
        ? prev.filter((id) => id !== sourceId)
        : [...prev, sourceId],
    );
  };

  const handleSelectAll = () => {
    setSelectedIds(pendingPayables.map((p) => p.sourceId));
  };

  const handleDeselectAll = () => {
    setSelectedIds([]);
  };

  const selectedPayables = pendingPayables.filter((p) =>
    selectedIds.includes(p.sourceId),
  );
  const totalSelectedAmount = selectedPayables.reduce(
    (sum, p) => sum + Number(p.amount),
    0,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!title.trim()) {
      setValidationError("Please enter a title for the check run.");
      return;
    }

    if (!runDate) {
      setValidationError("Please select a valid scheduled run date.");
      return;
    }

    if (hasActiveDraft) {
      setValidationError(
        `An active draft check run (${activeDraftRunNumber || "CR-DRAFT"}) already exists. Please approve or void it first.`,
      );
      return;
    }

    setValidationError(null);

    try {
      await onSubmit({
        title: title.trim(),
        runDate: new Date(runDate).toISOString(),
        paymentMethod,
        notes: notes.trim() || undefined,
        selectedPayables,
      });
      onClose();
    } catch (err: unknown) {
      const msg =
        (
          err as {
            response?: {
              data?: { error?: { message?: string }; message?: string };
            };
          }
        )?.response?.data?.error?.message ||
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ||
        "Failed to create check run. Please review inputs.";
      setValidationError(msg);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl bg-[#0F0F0F] border border-[#262626] shadow-2xl overflow-hidden rounded-lg flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#262626] bg-[#141414] shrink-0">
          <div className="flex items-center gap-2.5">
            <FileCheck className="h-5 w-5 text-[#A68B5B]" />
            <div>
              <h2 className="text-base font-semibold text-white tracking-wide">
                New AP Check Run
              </h2>
              <p className="text-xs text-[#737373]">
                Batch Accounts Payable Disbursement
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#737373] hover:text-white transition-colors p-1"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form
          noValidate
          onSubmit={handleSubmit}
          className="p-6 space-y-5 overflow-y-auto"
        >
          {validationError && (
            <div className="flex items-center gap-2 p-3 bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs rounded">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {hasActiveDraft && (
            <div className="flex items-start gap-2.5 p-3.5 bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs rounded">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold block mb-0.5">
                  Active Draft In Progress ({activeDraftRunNumber})
                </span>
                An active draft check run already exists for this organization.
                You must approve, process, or void the current draft before
                launching a new run.
              </div>
            </div>
          )}

          {/* Basic Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5 sm:col-span-2">
              <label
                htmlFor={`${formId}-title`}
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
              >
                Run Title <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                id={`${formId}-title`}
                name="title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. AP Run - Subcontractors & Per Diem"
                className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] focus:ring-1 focus:ring-[#A68B5B] rounded transition-colors placeholder-[#525252]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={`${formId}-date`}
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
              >
                Scheduled Run Date <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="date"
                  id={`${formId}-date`}
                  name="runDate"
                  required
                  value={runDate}
                  onChange={(e) => setRunDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={`${formId}-method`}
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
              >
                Disbursement Method <span className="text-rose-500">*</span>
              </label>
              <select
                id={`${formId}-method`}
                name="paymentMethod"
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(e.target.value as PaymentMethod)
                }
                className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option
                    key={m.value}
                    value={m.value}
                    className="bg-[#171717]"
                  >
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Payables Selection Section */}
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between">
              <div>
                <label className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider">
                  Select Payables to Disburse
                </label>
                <p className="text-xs text-[#737373]">
                  {selectedPayables.length} of {pendingPayables.length} items
                  selected • Total:{" "}
                  <span className="font-semibold text-white">
                    {formatCurrency(totalSelectedAmount)}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="text-xs text-[#A68B5B] hover:text-[#C4A875] font-medium transition-colors"
                >
                  Select All
                </button>
                <span className="text-[#3A3A3A]">•</span>
                <button
                  type="button"
                  onClick={handleDeselectAll}
                  className="text-xs text-[#737373] hover:text-white font-medium transition-colors"
                >
                  Deselect All
                </button>
              </div>
            </div>

            {pendingPayables.length === 0 ? (
              <div className="p-6 bg-[#141414] border border-[#262626] rounded text-center">
                <p className="text-xs text-[#737373]">
                  No pending approved payables in the queue. You can still
                  create a blank check run and add line items later.
                </p>
              </div>
            ) : (
              <div className="border border-[#262626] bg-[#141414] rounded max-h-56 overflow-y-auto divide-y divide-[#202020]">
                {pendingPayables.map((payable) => {
                  const isChecked = selectedIds.includes(payable.sourceId);
                  return (
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isChecked}
                      key={payable.sourceId}
                      onClick={() => toggleSelectPayable(payable.sourceId)}
                      className={`w-full flex items-center justify-between p-3 text-left transition-colors ${
                        isChecked
                          ? "bg-[#1C1A14] hover:bg-[#232018]"
                          : "hover:bg-[#1A1A1A]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 pr-3">
                        {isChecked ? (
                          <CheckSquare className="h-4 w-4 text-[#A68B5B] shrink-0" />
                        ) : (
                          <Square className="h-4 w-4 text-[#525252] shrink-0" />
                        )}
                        <div className="truncate">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-white truncate">
                              {payable.payeeName}
                            </span>
                            <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#262626] text-[#A3A3A3] shrink-0">
                              {payable.payeeType}
                            </span>
                          </div>
                          <p className="text-xs text-[#737373] truncate mt-0.5">
                            {payable.description}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-sm font-semibold text-white">
                          {formatCurrency(payable.amount)}
                        </span>
                        <span className="block text-[10px] text-[#525252] uppercase">
                          {payable.sourceType.replace("_", " ")}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <label
              htmlFor={`${formId}-notes`}
              className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
            >
              Notes & Memo
            </label>
            <textarea
              id={`${formId}-notes`}
              name="notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Approved bi-weekly subcontractor retainage & labor per diem run."
              className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] focus:ring-1 focus:ring-[#A68B5B] rounded transition-colors placeholder-[#525252] resize-none"
            />
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-between pt-4 border-t border-[#262626]">
            <div className="text-xs text-[#737373]">
              Disbursing:{" "}
              <span className="font-semibold text-white">
                {formatCurrency(totalSelectedAmount)}
              </span>{" "}
              across {selectedPayables.length} payables
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#A3A3A3] hover:text-white bg-[#171717] hover:bg-[#222222] border border-[#2E2E2E] rounded transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || hasActiveDraft}
                className="px-5 py-2 text-xs font-semibold uppercase tracking-wider text-[#0A0A0A] bg-[#A68B5B] hover:bg-[#8A7048] disabled:opacity-50 disabled:pointer-events-none rounded transition-colors font-medium"
              >
                {isSubmitting
                  ? "Creating Check Run..."
                  : `Create Check Run (${selectedPayables.length} Items)`}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
