import { useEffect, useState, useCallback } from "react";
import { WifiOff, RefreshCcw, AlertTriangle } from "lucide-react";
import {
  processSyncQueue,
  getSyncQueue,
  getUnresolvedConflicts,
  addSyncConflictListener,
} from "@/lib/offline/sync-queue";
import { api } from "@/lib/api/core";
import { ConflictResolutionModal } from "@/components/ui/ConflictResolutionModal";

export const NetworkStatus = () => {
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingItems, setPendingItems] = useState(0);
  const [conflictCount, setConflictCount] = useState(0);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const refreshCounts = useCallback(() => {
    getSyncQueue().then((q) => setPendingItems(q.length));
    getUnresolvedConflicts().then((c) => setConflictCount(c.length));
  }, []);

  useEffect(() => {
    refreshCounts();

    const unsubscribeConflicts = addSyncConflictListener((conflicts) => {
      setConflictCount(
        conflicts.filter((c) => c.status === "unresolved").length,
      );
    });

    const handleOffline = () => {
      setIsOffline(true);
    };

    const handleOnline = async () => {
      setIsOffline(false);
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
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [refreshCounts]);

  if (!isOffline && pendingItems === 0 && !isSyncing && conflictCount === 0) {
    return null;
  }

  return (
    <>
      <div className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-full bg-[#1A1A1A] px-4 py-2 shadow-lg border border-[#333333] transition-all animate-in fade-in slide-in-from-bottom-4">
        {conflictCount > 0 ? (
          <>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-500/20 animate-pulse">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-medium text-white">
                Sync Conflict
              </span>
              <span className="text-xs text-amber-400/90">
                {conflictCount} item{conflictCount > 1 ? "s" : ""} need review
              </span>
            </div>
            <button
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
              <span className="text-sm font-medium text-white">Syncing...</span>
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

      <ConflictResolutionModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onResolved={() => refreshCounts()}
      />
    </>
  );
};
