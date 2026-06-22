import { useEffect, useState } from "react";
import { WifiOff, RefreshCcw } from "lucide-react";
import { processSyncQueue, getSyncQueue } from "../../lib/offline/sync-queue";
import { api } from "../../lib/api/core";

export const NetworkStatus = () => {
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingItems, setPendingItems] = useState(0);

  useEffect(() => {
    // Check initial queue length
    getSyncQueue().then((q) => setPendingItems(q.length));

    const handleOffline = () => {
      setIsOffline(true);
    };

    const handleOnline = async () => {
      setIsOffline(false);
      setIsSyncing(true);

      try {
        await processSyncQueue(api);
        setPendingItems(0);
      } catch (error) {
        console.error("Error during background sync:", error);
      } finally {
        setIsSyncing(false);
      }
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  if (!isOffline && pendingItems === 0 && !isSyncing) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-full bg-[#1A1A1A] px-4 py-2 shadow-lg border border-[#333333] transition-all animate-in fade-in slide-in-from-bottom-4">
      {isOffline ? (
        <>
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-red-500/20">
            <WifiOff className="h-4 w-4 text-red-500" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-medium text-white">Offline Mode</span>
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
            <span className="text-sm font-medium text-white">Sync Pending</span>
            <span className="text-xs text-[#A1A1AA]">
              {pendingItems} items ready
            </span>
          </div>
          <button
            onClick={() => {
              setIsSyncing(true);
              processSyncQueue(api).finally(() => setIsSyncing(false));
            }}
            className="ml-2 text-xs text-[#A68B5B] hover:text-[#C4A66D]"
          >
            Retry Now
          </button>
        </>
      ) : null}
    </div>
  );
};
