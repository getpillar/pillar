import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { budgetTransferApi } from "@/lib/api/budget.api";
import {
  X,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  FileSpreadsheet,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

export interface BudgetTransferRecord {
  id: string;
  transferNumber: string;
  amount: number;
  reason: string;
  status: string;
  rejectionReason?: string | null;
  createdAt: string;
  fromBudgetItem?: { category: string; description: string } | null;
  toBudgetItem?: { category: string; description: string } | null;
}

interface BudgetTransferListModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
}

export function BudgetTransferListModal({
  isOpen,
  onClose,
  projectId,
}: BudgetTransferListModalProps) {
  const queryClient = useQueryClient();
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<string>("");

  const { data: transfers, isLoading } = useQuery({
    queryKey: ["budget-transfers", projectId],
    queryFn: () => budgetTransferApi.list(projectId).then((res) => res.data),
    enabled: isOpen && !!projectId,
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => budgetTransferApi.approve(id),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["budget-transfers", projectId],
      });
      queryClient.invalidateQueries({
        queryKey: ["budget-analytics", projectId],
      });
      queryClient.invalidateQueries({ queryKey: ["budget-items", projectId] });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      budgetTransferApi.reject(id, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["budget-transfers", projectId],
      });
      setRejectingId(null);
      setRejectReason("");
    },
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm animate-in fade-in-80">
      <div className="w-full max-w-2xl bg-[#0A0A0A] border-l border-[#1A1A1A] h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="p-6 border-b border-[#1A1A1A] flex items-center justify-between bg-[#111111]">
          <div>
            <p className="text-xs tracking-[0.2em] text-[#A68B5B] uppercase mb-1">
              Approval Trail
            </p>
            <h2 className="text-xl font-bold text-white tracking-tight">
              Budget Transfers
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-[#4A5568] hover:text-white transition-colors rounded"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center h-48 text-[#718096]">
              <RefreshCw className="h-8 w-8 animate-spin text-[#A68B5B] mb-3" />
              <p className="text-sm">Fetching budget transfer logs...</p>
            </div>
          ) : !transfers || transfers.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-[#718096] text-center border border-dashed border-[#1A1A1A] rounded p-8">
              <FileSpreadsheet
                className="h-10 w-10 text-[#2A2A2A] mb-3"
                strokeWidth={1}
              />
              <p className="text-white font-medium">
                No transfer history found
              </p>
              <p className="text-xs text-[#4A5568] mt-1">
                Requested budget reallocations and approval logs will appear
                here.
              </p>
            </div>
          ) : (
            transfers.map((item: BudgetTransferRecord) => (
              <div
                key={item.id}
                className="p-4 rounded border border-[#1A1A1A] bg-[#111111] space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {item.status === "approved" ? (
                      <CheckCircle2 className="h-4 w-4 text-green-400" />
                    ) : item.status === "rejected" ? (
                      <XCircle className="h-4 w-4 text-red-400" />
                    ) : (
                      <Clock className="h-4 w-4 text-amber-400" />
                    )}
                    <span className="text-sm font-bold text-white uppercase tracking-wide">
                      {item.transferNumber}
                    </span>
                    <span className="text-xs font-semibold text-[#A68B5B]">
                      ${item.amount.toLocaleString()}
                    </span>
                  </div>

                  <span className="text-xs text-[#4A5568]">
                    {formatDistanceToNow(new Date(item.createdAt), {
                      addSuffix: true,
                    })}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs p-3 bg-[#0A0A0A] rounded border border-[#1A1A1A]">
                  <div className="text-[#E1E1E1]">
                    <span className="text-[#718096] block uppercase text-[10px]">
                      From:
                    </span>
                    {item.fromBudgetItem?.description || "Source Item"}
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#A68B5B] shrink-0" />
                  <div className="text-[#E1E1E1] text-right">
                    <span className="text-[#718096] block uppercase text-[10px]">
                      To:
                    </span>
                    {item.toBudgetItem?.description || "Destination Item"}
                  </div>
                </div>

                <p className="text-xs text-[#718096] italic">"{item.reason}"</p>

                {item.status === "pending" && (
                  <div className="pt-2 border-t border-[#1A1A1A] flex flex-col gap-2">
                    {rejectingId === item.id ? (
                      <div className="space-y-2 bg-[#0A0A0A] p-3 rounded border border-[#1A1A1A]">
                        <input
                          type="text"
                          placeholder="Reason for rejection..."
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          className="w-full p-2 bg-[#111111] border border-[#1A1A1A] text-white text-xs rounded focus:outline-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => setRejectingId(null)}
                            className="px-2.5 py-1 text-xs text-[#718096] hover:text-white"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() =>
                              rejectMutation.mutate({
                                id: item.id,
                                reason: rejectReason,
                              })
                            }
                            disabled={
                              !rejectReason.trim() || rejectMutation.isPending
                            }
                            className="px-3 py-1 bg-red-900/60 hover:bg-red-800 text-white text-xs font-semibold rounded disabled:opacity-50"
                          >
                            Confirm Reject
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setRejectingId(item.id)}
                          className="px-3 py-1.5 border border-red-900/40 text-red-400 hover:bg-red-950/30 text-xs font-semibold rounded transition-colors"
                        >
                          Reject
                        </button>
                        <button
                          onClick={() => approveMutation.mutate(item.id)}
                          disabled={approveMutation.isPending}
                          className="px-4 py-1.5 bg-[#A68B5B] hover:bg-[#8A7048] text-[#0A0A0A] text-xs font-semibold uppercase rounded transition-colors disabled:opacity-50"
                        >
                          Approve Transfer
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
