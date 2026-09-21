import { useState } from "react";
import { X, DollarSign, AlertCircle, CheckSquare, Square } from "lucide-react";
import type {
  RetainageRecordDTO,
  ReleaseReason,
  RequestRetainageReleasePayload,
  ReleaseCondition,
} from "@pillar/shared";

interface RequestReleaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: RequestRetainageReleasePayload) => Promise<unknown> | void;
  record: RetainageRecordDTO | null;
  isSubmitting?: boolean;
}

const REASONS: { value: ReleaseReason; label: string }[] = [
  { value: "substantial_completion", label: "Substantial Completion" },
  { value: "final_completion", label: "Final Completion" },
  { value: "partial_release", label: "Partial Release / Milestone" },
  { value: "contract_closeout", label: "Contract Closeout" },
];

const DEFAULT_CONDITIONS = [
  "Final Lien Waiver Received",
  "Punch List Items Completed",
  "As-Built Drawings Submitted",
  "Warranty Documentation Delivered",
];

export function RequestReleaseModal({
  isOpen,
  onClose,
  onSubmit,
  record,
  isSubmitting = false,
}: RequestReleaseModalProps) {
  const balanceHeld = record ? Number(record.balanceHeld) : 0;

  const [releaseAmount, setReleaseAmount] = useState<string>("");
  const [releaseReason, setReleaseReason] = useState<ReleaseReason>(
    "substantial_completion",
  );
  const [releaseDate, setReleaseDate] = useState<string>(
    new Date().toISOString().split("T")[0],
  );
  const [notes, setNotes] = useState<string>("");
  const [selectedConditions, setSelectedConditions] = useState<string[]>([
    "Final Lien Waiver Received",
  ]);
  const [validationError, setValidationError] = useState<string | null>(null);

  if (!isOpen || !record) return null;

  const handleFullBalance = () => {
    setReleaseAmount(balanceHeld.toFixed(2));
  };

  const toggleCondition = (conditionText: string) => {
    setSelectedConditions((prev) =>
      prev.includes(conditionText)
        ? prev.filter((c) => c !== conditionText)
        : [...prev, conditionText],
    );
  };

  const handleClose = () => {
    setReleaseAmount("");
    setReleaseReason("substantial_completion");
    setNotes("");
    setValidationError(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const amountNum = parseFloat(releaseAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      setValidationError(
        "Please enter a valid release amount greater than $0.00.",
      );
      return;
    }

    if (amountNum > balanceHeld) {
      setValidationError(
        `Release amount ($${amountNum.toLocaleString()}) cannot exceed the current balance held ($${balanceHeld.toLocaleString()}).`,
      );
      return;
    }

    if (!releaseDate) {
      setValidationError("Please select an effective release date.");
      return;
    }

    setValidationError(null);

    const conditionsPayload: ReleaseCondition[] = selectedConditions.map(
      (c) => ({
        condition: c,
        met: true,
        metAt: new Date().toISOString(),
      }),
    );

    const payload: RequestRetainageReleasePayload = {
      releaseAmount: amountNum,
      releaseDate: new Date(releaseDate).toISOString(),
      releaseReason,
      notes: notes.trim() || undefined,
      conditions: conditionsPayload.length > 0 ? conditionsPayload : undefined,
    };

    try {
      await onSubmit(payload);
      handleClose();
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
        "Failed to request retainage release. Please check your inputs.";
      setValidationError(msg);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-xl bg-[#0F0F0F] border border-[#262626] shadow-2xl overflow-hidden rounded-lg flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#262626] bg-[#141414] shrink-0">
          <div className="flex items-center gap-2.5">
            <DollarSign className="h-5 w-5 text-[#A68B5B]" />
            <div>
              <h2 className="text-base font-semibold text-white tracking-wide">
                Request Retainage Release
              </h2>
              <p className="text-xs text-[#737373]">
                {record.subcontractorId
                  ? `Subcontractor: ${record.subcontractorId}`
                  : record.vendorId
                    ? `Vendor: ${record.vendorId}`
                    : "Contract Milestone Release"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="text-[#737373] hover:text-white transition-colors p-1"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Body */}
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

          {/* Balance Overview Banner */}
          <div className="p-4 bg-[#141414] border border-[#262626] rounded flex items-center justify-between">
            <div>
              <p className="text-[10px] uppercase font-bold text-[#737373] tracking-widest">
                Current Balance Held
              </p>
              <p className="text-xl font-bold text-white tracking-tight mt-0.5">
                $
                {balanceHeld.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
            </div>
            <button
              type="button"
              onClick={handleFullBalance}
              className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-[#A68B5B] hover:text-[#0A0A0A] bg-[#A68B5B]/10 hover:bg-[#A68B5B] border border-[#A68B5B]/30 rounded transition-colors"
            >
              Release Full Balance
            </button>
          </div>

          {/* Release Amount */}
          <div className="space-y-1.5">
            <label
              htmlFor="release-amount"
              className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
            >
              Release Amount ($) <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <DollarSign className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#525252]" />
              <input
                type="number"
                id="release-amount"
                name="releaseAmount"
                step="0.01"
                min="0.01"
                max={balanceHeld}
                required
                value={releaseAmount}
                onChange={(e) => setReleaseAmount(e.target.value)}
                placeholder="0.00"
                className="w-full pl-9 pr-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] focus:ring-1 focus:ring-[#A68B5B] rounded transition-colors placeholder-[#525252]"
              />
            </div>
          </div>

          {/* Reason & Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="release-reason"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
              >
                Release Reason <span className="text-rose-500">*</span>
              </label>
              <select
                id="release-reason"
                name="releaseReason"
                value={releaseReason}
                onChange={(e) =>
                  setReleaseReason(e.target.value as ReleaseReason)
                }
                className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors capitalize"
              >
                {REASONS.map((r) => (
                  <option
                    key={r.value}
                    value={r.value}
                    className="bg-[#171717]"
                  >
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="release-date"
                className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
              >
                Release Date <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="date"
                  id="release-date"
                  name="releaseDate"
                  required
                  value={releaseDate}
                  onChange={(e) => setReleaseDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] rounded transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Verification Conditions */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider">
              Release Conditions & Prerequisites
            </label>
            <div className="space-y-2 bg-[#141414] border border-[#262626] p-3.5 rounded">
              {DEFAULT_CONDITIONS.map((cond) => {
                const isChecked = selectedConditions.includes(cond);
                return (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isChecked}
                    key={cond}
                    onClick={() => toggleCondition(cond)}
                    className="w-full flex items-center gap-2.5 text-left text-xs text-[#E1E1E1] hover:text-white py-1 transition-colors"
                  >
                    {isChecked ? (
                      <CheckSquare className="h-4 w-4 text-[#A68B5B] shrink-0" />
                    ) : (
                      <Square className="h-4 w-4 text-[#525252] shrink-0" />
                    )}
                    <span>{cond}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Justification Notes */}
          <div className="space-y-1.5">
            <label
              htmlFor="release-notes"
              className="block text-xs font-semibold text-[#A3A3A3] uppercase tracking-wider"
            >
              Notes & Justification
            </label>
            <textarea
              id="release-notes"
              name="notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Punch list signed off by architect; final release recommended."
              className="w-full px-3.5 py-2.5 bg-[#171717] border border-[#2E2E2E] text-white text-sm focus:outline-none focus:border-[#A68B5B] focus:ring-1 focus:ring-[#A68B5B] rounded transition-colors placeholder-[#525252] resize-none"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#262626]">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-[#A3A3A3] hover:text-white bg-[#171717] hover:bg-[#222222] border border-[#2E2E2E] rounded transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-xs font-semibold uppercase tracking-wider text-[#0A0A0A] bg-[#A68B5B] hover:bg-[#8A7048] disabled:opacity-50 disabled:pointer-events-none rounded transition-colors"
            >
              {isSubmitting ? "Submitting..." : "Submit Release Request"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
