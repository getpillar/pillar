import { useState } from "react";
import {
  X,
  ArrowDownRight,
  ArrowUpRight,
  DollarSign,
  AlertCircle,
} from "lucide-react";
import type { LedgerEntryType, LedgerSourceCategory } from "@pillar/shared";

interface RecordLedgerEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    amount: number;
    currency?: string;
    entryType: LedgerEntryType;
    sourceCategory: LedgerSourceCategory;
    sourceId?: string;
    description: string;
  }) => Promise<unknown>;
  isSubmitting: boolean;
}

export function RecordLedgerEntryModal({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
}: RecordLedgerEntryModalProps) {
  const [entryType, setEntryType] = useState<LedgerEntryType>("CREDIT");
  const [sourceCategory, setSourceCategory] =
    useState<LedgerSourceCategory>("MANUAL_ADJUSTMENT");
  const [amount, setAmount] = useState<string>("");
  const [sourceId, setSourceId] = useState("");
  const [description, setDescription] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [validationError, setValidationError] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError("");

    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setValidationError("Please enter a valid positive transaction amount.");
      return;
    }

    if (!description.trim()) {
      setValidationError(
        "Please provide a description or memo for this transaction.",
      );
      return;
    }

    try {
      await onSubmit({
        amount: parsedAmount,
        currency,
        entryType,
        sourceCategory,
        sourceId: sourceId.trim() || undefined,
        description: description.trim(),
      });
      // Reset form
      setAmount("");
      setSourceId("");
      setDescription("");
      setValidationError("");
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error
          ? err.message
          : "Failed to record transaction. Please check inputs.";
      setValidationError(errorMsg);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg rounded-xl border border-[#1A1A1A] bg-[#0A0A0A] p-6 shadow-2xl space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1A1A1A] pb-4">
          <div>
            <span className="text-[10px] tracking-[0.2em] font-bold text-[#A68B5B] uppercase">
              Financial Accounting
            </span>
            <h2 className="text-xl font-medium text-white">
              Record Ledger Entry
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#718096] hover:text-white hover:bg-white/[0.04] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Error Alert */}
        {validationError && (
          <div className="flex items-center gap-2 p-3 rounded bg-red-950/20 border border-red-800/40 text-red-400 text-sm">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Entry Type Toggle: Credit (Inflow) vs Debit (Outflow) */}
          <div>
            <label className="block text-xs font-semibold text-[#A0AEC0] uppercase tracking-wider mb-2">
              Transaction Type
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setEntryType("CREDIT")}
                className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border text-sm font-medium transition-all ${
                  entryType === "CREDIT"
                    ? "bg-emerald-950/30 border-emerald-600 text-emerald-400 shadow-sm"
                    : "bg-[#111111] border-[#1A1A1A] text-[#718096] hover:text-white hover:bg-[#161616]"
                }`}
              >
                <ArrowDownRight className="h-4 w-4 text-emerald-400" />
                Credit (Cash In / Budget)
              </button>
              <button
                type="button"
                onClick={() => setEntryType("DEBIT")}
                className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border text-sm font-medium transition-all ${
                  entryType === "DEBIT"
                    ? "bg-rose-950/30 border-rose-600 text-rose-400 shadow-sm"
                    : "bg-[#111111] border-[#1A1A1A] text-[#718096] hover:text-white hover:bg-[#161616]"
                }`}
              >
                <ArrowUpRight className="h-4 w-4 text-rose-400" />
                Debit (Cash Out / Cost)
              </button>
            </div>
          </div>

          {/* Amount & Currency */}
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-[#A0AEC0] uppercase tracking-wider mb-1.5">
                Amount *
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#718096]">
                  <DollarSign className="h-4 w-4" />
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-[#111111] border border-[#1A1A1A] rounded-lg text-white placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#A0AEC0] uppercase tracking-wider mb-1.5">
                Currency
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full px-3 py-2 bg-[#111111] border border-[#1A1A1A] rounded-lg text-white focus:outline-none focus:border-[#A68B5B] transition-colors"
              >
                <option value="USD">USD ($)</option>
                <option value="CAD">CAD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>
          </div>

          {/* Category & Reference */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#A0AEC0] uppercase tracking-wider mb-1.5">
                Category
              </label>
              <select
                value={sourceCategory}
                onChange={(e) =>
                  setSourceCategory(e.target.value as LedgerSourceCategory)
                }
                className="w-full px-3 py-2 bg-[#111111] border border-[#1A1A1A] rounded-lg text-white focus:outline-none focus:border-[#A68B5B] transition-colors"
              >
                <option value="MANUAL_ADJUSTMENT">Manual Adjustment</option>
                <option value="EXPENSE">Expense</option>
                <option value="PAYMENT_APPLICATION">Payment Application</option>
                <option value="PURCHASE_ORDER">Purchase Order</option>
                <option value="CHECK_RUN">Check Run</option>
                <option value="CHANGE_ORDER">Change Order</option>
                <option value="RETAINAGE">Retainage</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#A0AEC0] uppercase tracking-wider mb-1.5">
                Reference ID / Doc #
              </label>
              <input
                type="text"
                placeholder="e.g. INV-1049, MEMO-01"
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                className="w-full px-3 py-2 bg-[#111111] border border-[#1A1A1A] rounded-lg text-white placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors"
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-[#A0AEC0] uppercase tracking-wider mb-1.5">
              Description / Memo *
            </label>
            <textarea
              rows={3}
              required
              placeholder="Provide a detailed audit memo or reason for this ledger entry..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 bg-[#111111] border border-[#1A1A1A] rounded-lg text-white placeholder-[#4A5568] focus:outline-none focus:border-[#A68B5B] transition-colors resize-none"
            />
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#1A1A1A]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-sm font-medium text-[#718096] hover:text-white bg-[#111111] hover:bg-[#161616] border border-[#1A1A1A] rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-sm font-medium text-black bg-[#A68B5B] hover:bg-[#b89d6c] rounded-lg shadow-sm transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? "Recording..." : "Record Entry"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
