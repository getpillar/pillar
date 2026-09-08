import { get, update, set } from "idb-keyval";
import { v4 as uuidv4 } from "uuid";

export interface SyncOperation {
  id: string;
  url: string;
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  headers: Record<string, string>;
  data?: unknown; // For JSON
  fileData?: {
    blob: Blob;
    fieldName: string;
    fileName: string;
  }; // For Form/Multipart data
  createdAt: number;
  retryCount: number;
  clientUpdatedAt?: string;
  baseUpdatedAt?: string;
}

export interface SyncConflict {
  id: string;
  operationId: string;
  url: string;
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  clientData?: unknown;
  serverData?: unknown;
  clientUpdatedAt?: string;
  serverUpdatedAt?: string;
  message?: string;
  conflictedAt: number;
  status: "unresolved" | "resolved";
  resolution?: "client_wins" | "server_wins" | "manual";
}

const SYNC_QUEUE_KEY = "pillar-sync-queue";
const SYNC_CONFLICTS_KEY = "pillar-sync-conflicts";

type ConflictListener = (conflicts: SyncConflict[]) => void;
const conflictListeners = new Set<ConflictListener>();

function notifyConflictListeners(conflicts: SyncConflict[]) {
  conflictListeners.forEach((listener) => {
    try {
      listener(conflicts);
    } catch (err) {
      console.error("[Offline Sync] Error in conflict listener:", err);
    }
  });

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("pillar:sync-conflict", {
        detail: {
          count: conflicts.filter((c) => c.status === "unresolved").length,
        },
      }),
    );
  }
}

/**
 * Adds a listener for changes to the conflict store.
 */
export function addSyncConflictListener(
  listener: ConflictListener,
): () => void {
  conflictListeners.add(listener);
  return () => {
    conflictListeners.delete(listener);
  };
}

/**
 * Adds an API operation to the IndexedDB sync queue.
 * Useful when the device is offline or when an optimistic update fails due to network.
 */
export async function enqueueSyncOperation(
  op: Omit<SyncOperation, "id" | "createdAt" | "retryCount">,
): Promise<SyncOperation> {
  const newOp: SyncOperation = {
    ...op,
    id: uuidv4(),
    createdAt: Date.now(),
    retryCount: 0,
  };

  await update(SYNC_QUEUE_KEY, (queue: SyncOperation[] | undefined) => {
    return [...(queue || []), newOp];
  });

  // Optionally trigger background sync if supported
  if (
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    typeof window !== "undefined" &&
    "SyncManager" in window
  ) {
    try {
      const registration = await navigator.serviceWorker.ready;
      // @ts-expect-error - SyncManager types might not be fully available
      await registration.sync.register("pillar-sync");
    } catch (err) {
      console.warn("Background Sync not supported", err);
    }
  }

  return newOp;
}

/**
 * Retrieves the current queue.
 */
export async function getSyncQueue(): Promise<SyncOperation[]> {
  return (await get<SyncOperation[]>(SYNC_QUEUE_KEY)) || [];
}

/**
 * Clears an operation from the queue.
 */
export async function dequeueSyncOperation(id: string): Promise<void> {
  await update(SYNC_QUEUE_KEY, (queue: SyncOperation[] | undefined) => {
    return (queue || []).filter((op) => op.id !== id);
  });
}

/**
 * Increments the retry count for an operation if it fails.
 */
export async function incrementRetryCount(id: string): Promise<void> {
  await update(SYNC_QUEUE_KEY, (queue: SyncOperation[] | undefined) => {
    return (queue || []).map((op) => {
      if (op.id === id) {
        return { ...op, retryCount: op.retryCount + 1 };
      }
      return op;
    });
  });
}

/**
 * Retrieves all stored sync conflicts.
 */
export async function getSyncConflicts(): Promise<SyncConflict[]> {
  return (await get<SyncConflict[]>(SYNC_CONFLICTS_KEY)) || [];
}

/**
 * Retrieves unresolved sync conflicts.
 */
export async function getUnresolvedConflicts(): Promise<SyncConflict[]> {
  const all = await getSyncConflicts();
  return all.filter((c) => c.status === "unresolved");
}

/**
 * Records a new conflict into IndexedDB and notifies listeners.
 */
export async function recordSyncConflict(
  conflict: Omit<SyncConflict, "id" | "conflictedAt" | "status">,
): Promise<SyncConflict> {
  const newConflict: SyncConflict = {
    ...conflict,
    id: uuidv4(),
    conflictedAt: Date.now(),
    status: "unresolved",
  };

  let updatedList: SyncConflict[] = [];
  await update(SYNC_CONFLICTS_KEY, (list: SyncConflict[] | undefined) => {
    updatedList = [...(list || []), newConflict];
    return updatedList;
  });

  notifyConflictListeners(updatedList);
  return newConflict;
}

/**
 * Dismisses or removes a conflict.
 */
export async function dismissSyncConflict(conflictId: string): Promise<void> {
  let updatedList: SyncConflict[] = [];
  await update(SYNC_CONFLICTS_KEY, (list: SyncConflict[] | undefined) => {
    updatedList = (list || []).filter((c) => c.id !== conflictId);
    return updatedList;
  });

  notifyConflictListeners(updatedList);
}

/**
 * Resolves a sync conflict according to user choice:
 * - "client_wins": re-attempts the mutation with X-Force-Override: true (or enqueues if offline)
 * - "server_wins": discards local mutation, accepting server state
 * - "manual": sends mergedData with X-Force-Override: true
 */
export async function resolveSyncConflict(
  conflictId: string,
  resolution: "client_wins" | "server_wins" | "manual",
  mergedData?: unknown,
  apiClient?: import("axios").AxiosInstance,
): Promise<void> {
  const conflicts = await getSyncConflicts();
  const conflict = conflicts.find((c) => c.id === conflictId);
  if (!conflict) return;

  if (resolution === "client_wins" || resolution === "manual") {
    const dataToSend =
      resolution === "manual" ? mergedData : conflict.clientData;
    const headers: Record<string, string> = {
      "X-Force-Override": "true",
      "Content-Type": "application/json",
    };

    if (apiClient && (typeof navigator === "undefined" || navigator.onLine)) {
      try {
        await apiClient.request({
          url: conflict.url,
          method: conflict.method,
          headers,
          data: dataToSend,
        });
      } catch {
        // If network fails during resolution, enqueue with force override
        await enqueueSyncOperation({
          url: conflict.url,
          method: conflict.method,
          headers,
          data: dataToSend,
        });
      }
    } else {
      await enqueueSyncOperation({
        url: conflict.url,
        method: conflict.method,
        headers,
        data: dataToSend,
      });
    }
  }

  // Mark conflict as resolved
  let updatedList: SyncConflict[] = [];
  await update(SYNC_CONFLICTS_KEY, (list: SyncConflict[] | undefined) => {
    updatedList = (list || []).map((c) => {
      if (c.id === conflictId) {
        return { ...c, status: "resolved" as const, resolution };
      }
      return c;
    });
    return updatedList;
  });

  notifyConflictListeners(updatedList);
}

/**
 * Clears all conflicts from storage.
 */
export async function clearSyncConflicts(): Promise<void> {
  await set(SYNC_CONFLICTS_KEY, []);
  notifyConflictListeners([]);
}

/**
 * Processes the queue sequentially.
 * Used when the application comes back online.
 */
export async function processSyncQueue(
  apiClient: import("axios").AxiosInstance,
): Promise<void> {
  const queue = await getSyncQueue();
  if (queue.length === 0) return;

  console.log(`Processing ${queue.length} offline operations...`);

  // Sort by creation time to maintain operation order
  queue.sort((a, b) => a.createdAt - b.createdAt);

  for (const op of queue) {
    try {
      let requestData = op.data;

      // Handle Blob/FormData if a file was attached offline
      if (op.fileData) {
        const formData = new FormData();
        // Append JSON data if any
        if (op.data && typeof op.data === "object") {
          const dataObj = op.data as Record<string, string | Blob>;
          Object.keys(dataObj).forEach((key) => {
            // eslint-disable-next-line security/detect-object-injection
            formData.append(key, dataObj[key]);
          });
        }
        formData.append(
          op.fileData.fieldName,
          op.fileData.blob,
          op.fileData.fileName,
        );
        requestData = formData;
      }

      await apiClient.request({
        url: op.url,
        method: op.method,
        headers: op.headers,
        data: requestData,
      });

      // Remove from queue upon success
      await dequeueSyncOperation(op.id);
    } catch (error: unknown) {
      console.error(`Failed to sync operation ${op.id}`, error);

      const err = error as import("axios").AxiosError;

      // Handle 409 Conflict: Record in conflict store for reconciliation
      if (err.response && err.response.status === 409) {
        console.warn(
          `[Offline Sync] Operation ${op.id} encountered 409 Conflict. Moving to conflict store for reconciliation.`,
        );

        const respData = err.response.data as
          | {
              error?: {
                message?: string;
                details?: {
                  serverUpdatedAt?: string;
                  clientUpdatedAt?: string;
                  currentData?: unknown;
                };
              };
              data?: unknown;
            }
          | undefined;

        const serverUpdatedAt =
          respData?.error?.details?.serverUpdatedAt ||
          ((respData?.data as Record<string, unknown> | undefined)
            ?.updatedAt as string | undefined) ||
          new Date().toISOString();

        const serverData =
          respData?.error?.details?.currentData || respData?.data;

        await recordSyncConflict({
          operationId: op.id,
          url: op.url,
          method: op.method,
          clientData: op.data,
          serverData,
          clientUpdatedAt: op.baseUpdatedAt || op.clientUpdatedAt,
          serverUpdatedAt,
          message:
            respData?.error?.message ||
            "Record was modified on the server while you were offline.",
        });

        // Dequeue from active retry queue so it doesn't fail continuously
        await dequeueSyncOperation(op.id);
      } else if (
        err.response &&
        err.response.status >= 400 &&
        err.response.status < 500
      ) {
        console.warn(
          `Operation ${op.id} failed with ${err.response.status}, removing from queue.`,
        );
        await dequeueSyncOperation(op.id);
      } else {
        await incrementRetryCount(op.id);
      }
    }
  }
}
