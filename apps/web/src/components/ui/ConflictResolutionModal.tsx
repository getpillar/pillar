import { useState, useEffect, useCallback } from "react";
import { AlertTriangle, X, Check, RefreshCw, ArrowRight } from "lucide-react";
import {
  getUnresolvedConflicts,
  resolveSyncConflict,
  dismissSyncConflict,
  type SyncConflict,
} from "@/lib/offline/sync-queue";
import { api } from "@/lib/api/core";
import { useAccessibleDialog } from "@/lib/a11y/useAccessibleDialog";

interface ConflictResolutionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onResolved?: () => void;
}

export function ConflictResolutionModal({
  isOpen,
  onClose,
  onResolved,
}: ConflictResolutionModalProps) {
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [loading, setLoading] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const dialogRef = useAccessibleDialog({ isOpen, onClose });

  const loadConflicts = useCallback(async () => {
    setLoading(true);
    try {
      const items = await getUnresolvedConflicts();
      setConflicts(items);
      if (items.length === 0 && onResolved) {
        onResolved();
      }
    } catch (err) {
      console.error("[Offline Sync] Failed to load conflicts:", err);
    } finally {
      setLoading(false);
    }
  }, [onResolved]);

  useEffect(() => {
    if (isOpen) {
      loadConflicts();
    }
  }, [isOpen, loadConflicts]);

  const handleResolve = async (
    conflictId: string,
    resolution: "client_wins" | "server_wins",
  ) => {
    setResolvingId(conflictId);
    try {
      await resolveSyncConflict(conflictId, resolution, undefined, api);
      await loadConflicts();
    } catch (err) {
      console.error(
        `[Offline Sync] Failed to resolve conflict ${conflictId}:`,
        err,
      );
    } finally {
      setResolvingId(null);
    }
  };

  const handleDismiss = async (conflictId: string) => {
    setResolvingId(conflictId);
    try {
      await dismissSyncConflict(conflictId);
      await loadConflicts();
    } catch (err) {
      console.error(
        `[Offline Sync] Failed to dismiss conflict ${conflictId}:`,
        err,
      );
    } finally {
      setResolvingId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-conflicts-title"
      tabIndex={-1}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm animate-in fade-in-80 p-4 focus:outline-none"
    >
      <div className="w-full max-w-2xl bg-[#111111] border border-[#222222] rounded-xl flex flex-col shadow-2xl overflow-hidden max-h-[85vh]">
        {/* Header */}
        <div className="p-5 border-b border-[#222222] flex items-center justify-between bg-[#161616]">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-500/10 rounded-lg text-amber-400">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="sync-conflicts-title"
                className="text-base font-semibold text-white tracking-tight"
              >
                Sync Conflicts &amp; Failed Replays ({conflicts.length})
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                Review server conflicts and offline actions that failed to
                replay.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[#71717A] hover:text-white transition-colors rounded-md"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Conflict List Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-[#71717A]">
              <RefreshCw className="h-6 w-6 animate-spin text-[#A68B5B] mb-2" />
              <span className="text-xs">Checking conflicts...</span>
            </div>
          ) : conflicts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-[#71717A] text-center">
              <div className="h-10 w-10 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-400 mb-3">
                <Check className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-white">
                All Conflicts Resolved
              </p>
              <p className="text-xs text-[#71717A] mt-1 max-w-xs">
                Your offline queue and server records are synchronized.
              </p>
            </div>
          ) : (
            conflicts.map((c) => (
              <div
                key={c.id}
                className="bg-[#1A1A1A] border border-[#2A2A2A] rounded-lg p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded uppercase tracking-wider ${
                        c.failureType === "replay_error"
                          ? "bg-red-500/20 text-red-300 border border-red-500/30"
                          : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                      }`}
                    >
                      {c.failureType === "replay_error"
                        ? `Replay Failed${c.httpStatus ? ` (${c.httpStatus})` : ""}`
                        : "Version Conflict"}
                    </span>
                    <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-[#2A2A2A] text-[#E4E4E7]">
                      {c.method}
                    </span>
                    <span className="text-xs font-mono text-[#A1A1AA] truncate max-w-md">
                      {c.url}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#71717A] shrink-0">
                    {new Date(c.conflictedAt).toLocaleTimeString()}
                  </span>
                </div>

                {c.message && (
                  <p className="text-xs text-amber-200/90 bg-[#141414] border border-[#262626] rounded px-3 py-2">
                    {c.message}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-3 text-xs">
                  {/* Client Snapshot */}
                  <div className="bg-[#141414] border border-[#262626] rounded p-2.5">
                    <div className="flex items-center justify-between text-[#A1A1AA] mb-1.5 font-medium">
                      <span>Your Offline Version</span>
                      <span className="text-[10px] text-[#71717A]">
                        {c.clientUpdatedAt
                          ? new Date(c.clientUpdatedAt).toLocaleTimeString()
                          : "Client draft"}
                      </span>
                    </div>
                    <pre className="text-[11px] text-[#D4D4D8] overflow-x-auto max-h-28 font-mono bg-[#0D0D0D] p-2 rounded border border-[#1F1F1F]">
                      {c.clientData
                        ? JSON.stringify(c.clientData, null, 2)
                        : "No payload"}
                    </pre>
                  </div>

                  {/* Server Snapshot */}
                  <div className="bg-[#141414] border border-[#262626] rounded p-2.5">
                    <div className="flex items-center justify-between text-amber-400/90 mb-1.5 font-medium">
                      <span>Server Record</span>
                      <span className="text-[10px] text-amber-400/70">
                        {c.serverUpdatedAt
                          ? new Date(c.serverUpdatedAt).toLocaleTimeString()
                          : "Newer version"}
                      </span>
                    </div>
                    <pre className="text-[11px] text-[#D4D4D8] overflow-x-auto max-h-28 font-mono bg-[#0D0D0D] p-2 rounded border border-[#1F1F1F]">
                      {c.serverData
                        ? JSON.stringify(c.serverData, null, 2)
                        : "Modified on server"}
                    </pre>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-between pt-2 border-t border-[#262626]">
                  <button
                    onClick={() => handleDismiss(c.id)}
                    disabled={resolvingId === c.id}
                    className="text-xs text-[#71717A] hover:text-[#A1A1AA] transition-colors"
                  >
                    Dismiss
                  </button>
                  <div className="flex items-center gap-2">
                    {c.failureType !== "replay_error" && (
                      <button
                        onClick={() => handleResolve(c.id, "server_wins")}
                        disabled={resolvingId === c.id}
                        className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#262626] hover:bg-[#333333] text-white transition-colors flex items-center gap-1.5"
                      >
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Keep Server Version
                      </button>
                    )}
                    <button
                      onClick={() => handleResolve(c.id, "client_wins")}
                      disabled={resolvingId === c.id}
                      className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#A68B5B] hover:bg-[#B89C6C] text-black font-semibold transition-colors flex items-center gap-1.5 shadow-sm"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                      {c.failureType === "replay_error"
                        ? "Retry Replay"
                        : "Keep My Changes"}
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[#222222] bg-[#141414] flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-md text-xs font-medium bg-[#222222] hover:bg-[#2A2A2A] text-white transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
