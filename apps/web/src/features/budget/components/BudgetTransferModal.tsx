import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { budgetTransferApi } from "@/lib/api/budget.api";
import { X, ArrowRight, DollarSign } from "lucide-react";

interface BudgetItemOption {
  id: string;
  description: string;
  category: string;
  estimatedCost: number;
}

interface BudgetTransferModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  budgetItems: BudgetItemOption[];
}

export function BudgetTransferModal({
  isOpen,
  onClose,
  projectId,
  budgetItems,
}: BudgetTransferModalProps) {
  const queryClient = useQueryClient();
  const [fromBudgetItemId, setFromBudgetItemId] = useState<string>("");
  const [toBudgetItemId, setToBudgetItemId] = useState<string>("");
  const [amount, setAmount] = useState<string>("");
  const [reason, setReason] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedFromItem = budgetItems.find((i) => i.id === fromBudgetItemId);

  const createMutation = useMutation({
    mutationFn: budgetTransferApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["budget-transfers", projectId],
      });
      queryClient.invalidateQueries({
        queryKey: ["budget-analytics", projectId],
      });
      onClose();
      setFromBudgetItemId("");
      setToBudgetItemId("");
      setAmount("");
      setReason("");
      setErrorMsg(null);
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      setErrorMsg(
        err.response?.data?.message || "Failed to submit budget transfer",
      );
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const numAmount = parseFloat(amount);
    if (
      !fromBudgetItemId ||
      !toBudgetItemId ||
      isNaN(numAmount) ||
      numAmount <= 0 ||
      !reason.trim()
    ) {
      setErrorMsg(
        "Please complete all required fields with a positive transfer amount.",
      );
      return;
    }

    if (fromBudgetItemId === toBudgetItemId) {
      setErrorMsg(
        "Source and destination budget line items must be different.",
      );
      return;
    }

    if (selectedFromItem && selectedFromItem.estimatedCost < numAmount) {
      setErrorMsg(
        `Insufficient funds in source item. Maximum available: $${selectedFromItem.estimatedCost.toLocaleString()}`,
      );
      return;
    }

    createMutation.mutate({
      projectId,
      fromBudgetItemId,
      toBudgetItemId,
      amount: numAmount,
      reason,
    });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in-80">
      <div className="w-full max-w-lg bg-[#0A0A0A] border border-[#1A1A1A] rounded shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between p-6 border-b border-[#1A1A1A] bg-[#111111]">
          <div>
            <p className="text-xs tracking-[0.2em] text-[#A68B5B] uppercase mb-1">
              Financial Control
            </p>
            <h3 className="text-xl font-bold text-white tracking-tight">
              Submit Budget Transfer
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[#4A5568] hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {errorMsg && (
            <div className="p-3 bg-red-950/20 border border-red-900/30 rounded text-xs text-red-400">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-xs text-[#718096] uppercase mb-1 font-medium">
              Source Budget Item (From)
            </label>
            <select
              value={fromBudgetItemId}
              onChange={(e) => setFromBudgetItemId(e.target.value)}
              className="w-full bg-[#111111] border border-[#1A1A1A] text-white text-sm p-2.5 rounded focus:border-[#A68B5B] focus:outline-none"
            >
              <option value="">-- Select Source Item --</option>
              {budgetItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.category.toUpperCase()} - {item.description} (Available:
                  ${item.estimatedCost.toLocaleString()})
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-center my-1 text-[#A68B5B]">
            <ArrowRight className="h-5 w-5 rotate-90 sm:rotate-0" />
          </div>

          <div>
            <label className="block text-xs text-[#718096] uppercase mb-1 font-medium">
              Destination Budget Item (To)
            </label>
            <select
              value={toBudgetItemId}
              onChange={(e) => setToBudgetItemId(e.target.value)}
              className="w-full bg-[#111111] border border-[#1A1A1A] text-white text-sm p-2.5 rounded focus:border-[#A68B5B] focus:outline-none"
            >
              <option value="">-- Select Destination Item --</option>
              {budgetItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.category.toUpperCase()} - {item.description} (Current: $
                  {item.estimatedCost.toLocaleString()})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-[#718096] uppercase mb-1 font-medium">
              Transfer Amount ($)
            </label>
            <div className="relative">
              <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A5568]" />
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-[#111111] border border-[#1A1A1A] text-white text-sm rounded focus:border-[#A68B5B] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#718096] uppercase mb-1 font-medium">
              Justification / Reason
            </label>
            <textarea
              rows={3}
              placeholder="Provide reason for reallocating estimated budget..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full p-3 bg-[#111111] border border-[#1A1A1A] text-white text-sm rounded focus:border-[#A68B5B] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-[#1A1A1A]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-[#1A1A1A] text-xs font-medium text-[#718096] uppercase hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="px-5 py-2 bg-[#A68B5B] text-[#0A0A0A] text-xs font-semibold uppercase hover:bg-[#8A7048] transition-colors disabled:opacity-50"
            >
              {createMutation.isPending ? "Submitting..." : "Submit Transfer"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
