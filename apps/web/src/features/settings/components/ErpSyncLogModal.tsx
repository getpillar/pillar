import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { erpApi } from "@/lib/api";
import { settingKeys } from "@/lib/query-keys";
import {
  X,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  FileText,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

export interface ErpSyncLogItem {
  id: string;
  syncType: string;
  direction: string;
  entityType: string;
  status: string;
  errorMessage?: string | null;
  errorCode?: string | null;
  startedAt: string;
  completedAt?: string | null;
}

interface ErpSyncLogModalProps {
  isOpen: boolean;
  onClose: () => void;
  connectionId: string | null;
  providerName: string;
}

export function ErpSyncLogModal({
  isOpen,
  onClose,
  connectionId,
  providerName,
}: ErpSyncLogModalProps) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const { data: logsData, isLoading } = useQuery({
    queryKey: ["erp-sync-logs", connectionId, statusFilter],
    queryFn: () =>
      connectionId
        ? erpApi.getSyncLogs(connectionId, { status: statusFilter })
        : Promise.resolve({
            items: [],
            meta: { page: 1, limit: 25, total: 0, totalPages: 0 },
          }),
    enabled: isOpen && !!connectionId,
  });

  const logs: ErpSyncLogItem[] = logsData?.items ?? [];

  const retryMutation = useMutation({
    mutationFn: (logId: string) => erpApi.retrySyncLog(logId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["erp-sync-logs", connectionId],
      });
      queryClient.invalidateQueries({ queryKey: settingKeys.erpConnections() });
    },
  });

  if (!isOpen || !connectionId) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm animate-in fade-in-80">
      <div className="w-full max-w-2xl bg-[#0A0A0A] border-l border-[#1A1A1A] h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="p-6 border-b border-[#1A1A1A] flex items-center justify-between bg-[#111111]">
          <div>
            <p className="text-xs tracking-[0.2em] text-[#A68B5B] uppercase mb-1">
              Sync Audit History
            </p>
            <h2 className="text-xl font-bold text-white tracking-tight">
              {providerName} Integration Logs
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-[#4A5568] hover:text-white transition-colors rounded"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Filter Toolbar */}
        <div className="p-4 border-b border-[#1A1A1A] flex items-center justify-between gap-4 bg-[#0A0A0A]">
          <div className="flex items-center gap-2">
            <span className="text-xs text-[#718096]">Filter:</span>
            {["all", "failed", "success", "in_progress"].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors uppercase tracking-wider ${
                  statusFilter === st
                    ? "bg-[#A68B5B] text-[#0A0A0A]"
                    : "bg-[#111111] text-[#718096] border border-[#1A1A1A] hover:text-white"
                }`}
              >
                {st.replace("_", " ")}
              </button>
            ))}
          </div>

          <button
            onClick={() =>
              queryClient.invalidateQueries({
                queryKey: ["erp-sync-logs", connectionId],
              })
            }
            className="text-xs text-[#A68B5B] hover:text-[#CBB588] flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        {/* Log List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center h-48 text-[#718096]">
              <RefreshCw className="h-8 w-8 animate-spin text-[#A68B5B] mb-3" />
              <p className="text-sm">Fetching ERP sync history...</p>
            </div>
          ) : logs.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-[#718096] text-center border border-dashed border-[#1A1A1A] rounded p-8">
              <FileText
                className="h-10 w-10 text-[#2A2A2A] mb-3"
                strokeWidth={1}
              />
              <p className="text-white font-medium">No sync records found</p>
              <p className="text-xs text-[#4A5568] mt-1">
                Synchronization events and retries will be recorded here.
              </p>
            </div>
          ) : (
            logs.map((log) => (
              <div
                key={log.id}
                className={`p-4 rounded border transition-all ${
                  log.status === "failed"
                    ? "border-red-900/40 bg-red-950/10"
                    : log.status === "success"
                      ? "border-[#1A1A1A] bg-[#111111]"
                      : "border-amber-900/30 bg-amber-950/10"
                }`}
              >
                <div className="flex items-start justify-between gap-4 mb-2">
                  <div className="flex items-center gap-2">
                    {log.status === "success" ? (
                      <CheckCircle2 className="h-4 w-4 text-green-400 shrink-0" />
                    ) : log.status === "failed" ? (
                      <XCircle className="h-4 w-4 text-red-400 shrink-0" />
                    ) : (
                      <Clock className="h-4 w-4 text-amber-400 animate-pulse shrink-0" />
                    )}
                    <span className="text-sm font-semibold text-white uppercase tracking-wide">
                      {log.entityType} ({log.direction})
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-[#1A1A1A] text-[#718096] uppercase">
                      {log.syncType}
                    </span>
                  </div>

                  <span className="text-xs text-[#4A5568]">
                    {formatDistanceToNow(new Date(log.startedAt), {
                      addSuffix: true,
                    })}
                  </span>
                </div>

                {log.errorMessage && (
                  <div className="mt-3 p-3 bg-red-950/20 border border-red-900/30 rounded text-xs text-red-300 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <p className="font-semibold text-red-400">Sync Error:</p>
                      <p className="mt-0.5 leading-relaxed font-mono">
                        {log.errorMessage}
                      </p>
                    </div>
                    <button
                      onClick={() => retryMutation.mutate(log.id)}
                      disabled={retryMutation.isPending}
                      className="px-3 py-1.5 bg-red-900/40 hover:bg-red-800/60 text-white text-xs font-semibold rounded flex items-center gap-1.5 transition-colors disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          retryMutation.isPending ? "animate-spin" : ""
                        }`}
                      />
                      Retry Sync
                    </button>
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
