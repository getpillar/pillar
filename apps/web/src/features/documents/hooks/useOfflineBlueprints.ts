import { useState, useCallback, useEffect } from "react";
import * as idb from "idb-keyval";
import type { BlueprintCacheEntry } from "@buildtrack/shared";

const META_STORE = "blueprint-meta";
const BLOB_STORE = "blueprint-blobs";

export function useOfflineBlueprints() {
  const [cachedEntries, setCachedEntries] = useState<BlueprintCacheEntry[]>([]);
  const [totalCacheBytes, setTotalCacheBytes] = useState(0);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  const refreshCacheInfo = useCallback(async () => {
    try {
      const metaKeys = await idb.keys(idb.createStore(META_STORE, META_STORE));
      const store = idb.createStore(META_STORE, META_STORE);
      
      const entries: BlueprintCacheEntry[] = [];
      let totalBytes = 0;
      
      for (const key of metaKeys) {
        const entry = await idb.get(key, store) as BlueprintCacheEntry;
        if (entry) {
          entries.push(entry);
          totalBytes += entry.sizeBytes || 0;
        }
      }
      
      setCachedEntries(entries);
      setTotalCacheBytes(totalBytes);
    } catch (err) {
      console.error("Failed to load offline cache info", err);
    }
  }, []);

  useEffect(() => {
    refreshCacheInfo();

    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [refreshCacheInfo]);

  const cacheBlueprint = async (entry: BlueprintCacheEntry, fileUrl: string) => {
    try {
      const response = await fetch(fileUrl);
      if (!response.ok) throw new Error("Failed to fetch PDF blob");
      const blob = await response.blob();
      
      const metaStore = idb.createStore(META_STORE, META_STORE);
      const blobStore = idb.createStore(BLOB_STORE, BLOB_STORE);
      
      await idb.set(entry.documentVersionId, entry, metaStore);
      await idb.set(entry.documentVersionId, blob, blobStore);
      
      await refreshCacheInfo();
      return true;
    } catch (err) {
      console.error("Failed to cache blueprint", err);
      return false;
    }
  };

  const getCachedBlob = async (documentVersionId: string): Promise<Blob | null> => {
    try {
      const blobStore = idb.createStore(BLOB_STORE, BLOB_STORE);
      return (await idb.get(documentVersionId, blobStore)) || null;
    } catch (err) {
      console.error("Failed to get cached blob", err);
      return null;
    }
  };

  const removeCachedBlueprint = async (documentVersionId: string) => {
    try {
      const metaStore = idb.createStore(META_STORE, META_STORE);
      const blobStore = idb.createStore(BLOB_STORE, BLOB_STORE);
      
      await idb.del(documentVersionId, metaStore);
      await idb.del(documentVersionId, blobStore);
      
      await refreshCacheInfo();
    } catch (err) {
      console.error("Failed to remove cached blueprint", err);
    }
  };

  const isCached = (documentVersionId: string) => {
    return cachedEntries.some(e => e.documentVersionId === documentVersionId);
  };

  return {
    cachedEntries,
    totalCacheBytes,
    isOffline,
    cacheBlueprint,
    getCachedBlob,
    removeCachedBlueprint,
    isCached,
    refreshCacheInfo
  };
}
