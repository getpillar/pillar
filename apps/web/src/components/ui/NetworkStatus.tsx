import { useEffect, useState, useCallback } from "react";
import { WifiOff, RefreshCcw, AlertTriangle, X } from "lucide-react";
import {
  processSyncQueue,
  getSyncQueue,
  getUnresolvedConflicts,
  addSyncConflictListener,
  addSyncQueueListener,
} from "@/lib/offline/sync-queue";
import {
  addOfflineBlockedListener,
  type OfflineBlockedActionDetail,
} from "@/lib/offline/offline-policy";
import { api } from "@/lib/api/core";
import { ConflictResolutionModal } from "@/components/ui/ConflictResolutionModal";

export const NetworkStatus = () => {
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false,
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingItems, setPendingItems] = useState(0);
  const [conflictCount, setConflictCount] = useState(0);
  const [blockedAction, setBlockedAction] =
    useState<OfflineBlockedActionDetail | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const refreshCounts = useCallback(() => {
    getSyncQueue()
      .then((q) => setPendingItems(q.length))
      .catch(() => {
        // Ignore IndexedDB unavailability in restricted environments
      });
    getUnresolvedConflicts()
      .then((c) => setConflictCount(c.length))
      .catch(() => {
        // Ignore IndexedDB unavailability in restricted environments
      });
  }, []);

  useEffect(() => {
    refreshCounts();

    const unsubscribeConflicts = addSyncConflictListener((conflicts) => {
      setConflictCount(
        conflicts.filter((c) => c.status === "unresolved").length,
      );
    });

    const unsubscribeQueue = addSyncQueueListener((queue) => {
      setPendingItems(queue.length);
    });

    const unsubscribeBlocked = addOfflineBlockedListener((detail) => {
      setBlockedAction(detail);
    });

    const handleOffline = () => {
      setIsOffline(true);
    };

    const handleOnline = async () => {
      setIsOffline(false);
      setBlockedAction(null);
      setIsSyncing(true);

      try {
        await processSyncQueue(api);
      } catch (error) {
        console.error("Error during background sync:", error);
      } finally {
        setIsSyncing(false);
        refreshCounts();
      }
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      unsubscribeConflicts();
      unsubscribeQueue();
      unsubscribeBlocked();
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [refreshCounts]);

  if (
    !isOffline &&
    pendingItems === 0 &&
    !isSyncing &&
    conflictCount === 0 &&
    !blockedAction
  ) {
    return null;
  }

  return (
    <>
      {blockedAction && (
        <div
          role="alert"
          className="fixed top-4 right-4 z-50 max-w-md flex items-start gap-3 rounded-lg bg-red-950/95 px-4 py-3 shadow-xl border border-red-500/40 text-red-100 animate-in fade-in slide-in-from-top-2"
        >
          <AlertTriangle className="h-4 w-4 text-red-400 mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-white">
              {blockedAction.message}
            </p>
            <p className="text-xs text-red-200/80 font-mono truncate mt-0.5">
              {blockedAction.method}{" "}
              {blockedAction.normalizedPath || blockedAction.url}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setBlockedAction(null)}
            aria-label="Dismiss offline warning"
            className="p-1 text-red-300 hover:text-white transition-colors rounded"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {(isOffline || pendingItems > 0 || isSyncing || conflictCount > 0) && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-full bg-[#1A1A1A] px-4 py-2 shadow-lg border border-[#333333] transition-all animate-in fade-in slide-in-from-bottom-4">
          {conflictCount > 0 ? (
            <>
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-500/20 animate-pulse">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
              </div>
              <div className="flex flex-col">
                <span className="text-sm font-medium text-white">
                  Sync Attention Needed
                </span>
                <span className="text-xs text-amber-400/90">
                  {conflictCount} item{conflictCount > 1 ? "s" : ""} failed or
                  conflicted
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(true)}
                className="ml-2 px-2.5 py-1 rounded text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-black transition-colors"
              >
                Resolve
              </button>
            </>
          ) : isOffline ? (
            <>
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-red-500/20">
                <WifiOff className="h-4 w-4 text-red-500" />
              </div>
              <div className="flex flex-col">
                <span className="text-sm font-medium text-white">
                  Offline Mode
                </span>
                <span className="text-xs text-[#A1A1AA]">
                  {pendingItems > 0
                    ? `${pendingItems} items queued`
                    : "Changes will be saved locally"}
                </span>
              </div>
            </>
          ) : isSyncing ? (
            <>
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#A68B5B]/20 animate-spin">
                <RefreshCcw className="h-4 w-4 text-[#A68B5B]" />
              </div>
              <div className="flex flex-col">
                <span className="text-sm font-medium text-white">
                  Syncing...
                </span>
                <span className="text-xs text-[#A1A1AA]">
                  Uploading local changes
                </span>
              </div>
            </>
          ) : pendingItems > 0 ? (
            <>
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-yellow-500/20">
                <RefreshCcw className="h-4 w-4 text-yellow-500" />
              </div>
              <div className="flex flex-col">
                <span className="text-sm font-medium text-white">
                  Sync Pending
                </span>
                <span className="text-xs text-[#A1A1AA]">
                  {pendingItems} items ready
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsSyncing(true);
                  processSyncQueue(api).finally(() => {
                    setIsSyncing(false);
                    refreshCounts();
                  });
                }}
                className="ml-2 text-xs text-[#A68B5B] hover:text-[#C4A66D]"
              >
                Retry Now
              </button>
            </>
          ) : null}
        </div>
      )}

      <ConflictResolutionModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onResolved={() => refreshCounts()}
      />
    </>
  );
};
