import { del } from "idb-keyval";
import { queryClient, REACT_QUERY_CACHE_KEY } from "@/lib/query-client";

const SYNC_QUEUE_IDB_KEY = "pillar-sync-queue";
const SYNC_CONFLICTS_IDB_KEY = "pillar-sync-conflicts";

export interface ClearClientCachesOptions {
  clearSyncQueue?: boolean;
}

/**
 * Purges client-side API & query caches on logout or tenant switch
 * to prevent stale cross-tenant or cross-user data leakage on shared devices.
 */
export async function clearClientCaches(
  options?: ClearClientCachesOptions,
): Promise<void> {
  // 1. Clear in-memory React Query cache
  queryClient.clear();

  // 2. Clear persisted IndexedDB caches (React Query + optionally offline sync queue)
  try {
    await del(REACT_QUERY_CACHE_KEY);
    if (options?.clearSyncQueue) {
      await del(SYNC_QUEUE_IDB_KEY);
      await del(SYNC_CONFLICTS_IDB_KEY);
    }
  } catch {
    // Ignore IndexedDB errors in restricted/jsdom environments
  }

  // 3. Purge any Service Worker CacheStorage API caches (e.g., legacy Workbox "api-cache")
  if (typeof window !== "undefined" && "caches" in window && window.caches) {
    try {
      const cacheNames = await window.caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => /api/i.test(name))
          .map((name) => window.caches.delete(name)),
      );
    } catch {
      // Ignore CacheStorage errors in restricted/jsdom environments
    }
  }
}
