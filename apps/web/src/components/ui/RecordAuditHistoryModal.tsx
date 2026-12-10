import { useQuery } from "@tanstack/react-query";
import { auditApi } from "@/lib/api/audit.api";
import { X, History, Clock, ArrowRight } from "lucide-react";
import type { RecordAuditDiff } from "@pillar/shared";
import { useAccessibleDialog } from "@/lib/a11y/useAccessibleDialog";

interface RecordAuditHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  model: string;
  recordId: string;
  recordTitle?: string;
}

export function RecordAuditHistoryModal({
  isOpen,
  onClose,
  model,
  recordId,
  recordTitle,
}: RecordAuditHistoryModalProps) {
  const { data, isLoading } = useQuery({
    queryKey: ["record-audit-history", model, recordId],
    queryFn: () => auditApi.getRecordHistory(model, recordId),
    enabled: isOpen && !!model && !!recordId,
  });

  const dialogRef = useAccessibleDialog({ isOpen, onClose });
  const diffs: RecordAuditDiff[] = data?.data?.data ?? [];

  if (!isOpen) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-audit-history-title"
      tabIndex={-1}
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm animate-in fade-in-80 focus:outline-none"
    >
      <div className="w-full max-w-xl bg-[#0A0A0A] border-l border-[#1A1A1A] h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="p-6 border-b border-[#1A1A1A] flex items-center justify-between bg-[#111111]">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-[#A68B5B]/10 rounded text-[#A68B5B]">
              <History className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="record-audit-history-title"
                className="text-lg font-bold text-white tracking-tight"
              >
                Change Audit History
              </h2>
              <p className="text-xs text-[#94A3B8]">
                {recordTitle || `${model} #${recordId}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close audit history"
            className="p-2 text-[#94A3B8] hover:text-white transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center h-48 text-[#94A3B8]">
              <Clock
                className="h-8 w-8 animate-spin text-[#A68B5B] mb-3"
                aria-hidden="true"
              />
              <p className="text-sm">Fetching audit timeline...</p>
            </div>
          ) : diffs.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-[#94A3B8] text-center border border-dashed border-[#1A1A1A] rounded p-8">
              <History
                className="h-10 w-10 text-[#64748B] mb-3"
                strokeWidth={1}
                aria-hidden="true"
              />
              <p className="text-white font-medium">No Audit Logs Found</p>
              <p className="text-xs text-[#94A3B8] mt-1">
                No recorded mutation history available for this item.
              </p>
            </div>
          ) : (
            diffs.map((diff) => (
              <div
                key={diff.id}
                className="p-4 rounded border border-[#1A1A1A] bg-[#111111] space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded ${
                        diff.action === "create"
                          ? "bg-green-950/60 text-green-400 border border-green-800/40"
                          : diff.action === "update"
                            ? "bg-blue-950/60 text-blue-400 border border-blue-800/40"
                            : "bg-red-950/60 text-red-400 border border-red-800/40"
                      }`}
                    >
                      {diff.action}
                    </span>
                    <span className="text-xs text-white font-semibold">
                      {diff.userName || diff.userEmail || "System Automation"}
                    </span>
                  </div>

                  <span className="text-[11px] text-[#718096] font-mono">
                    {new Date(diff.createdAt).toLocaleString()}
                  </span>
                </div>

                {/* Field Changes */}
                {diff.changes.length > 0 ? (
                  <div className="space-y-2 pt-1 border-t border-[#1A1A1A]">
                    {diff.changes.map((ch, idx) => (
                      <div
                        key={idx}
                        className="text-xs grid grid-cols-3 gap-2 p-2 bg-[#0A0A0A] rounded border border-[#1A1A1A]"
                      >
                        <span className="font-medium text-[#A68B5B] uppercase truncate">
                          {ch.field}
                        </span>
                        <span className="text-red-400/80 font-mono truncate line-through">
                          {JSON.stringify(ch.oldValue)}
                        </span>
                        <span className="text-green-400 font-mono truncate flex items-center gap-1">
                          <ArrowRight
                            className="h-3 w-3 text-[#94A3B8] shrink-0"
                            aria-hidden="true"
                          />
                          {JSON.stringify(ch.newValue)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#94A3B8] italic">
                    Record created / initial snapshot saved
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
