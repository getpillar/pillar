import { get, update, set } from "idb-keyval";
import { v4 as uuidv4 } from "uuid";

export interface SyncFileEntry {
  fieldName: string;
  blob: Blob;
  fileName: string;
}

export interface SyncFormFieldEntry {
  key: string;
  value: string;
}

export interface SyncOperation {
  id: string;
  url: string;
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  headers: Record<string, string>;
  data?: unknown; // For JSON or extracted FormData dictionary
  fileData?: SyncFileEntry; // Backwards compatibility for single file
  files?: SyncFileEntry[]; // Multiple files/attachments
  formDataFields?: SyncFormFieldEntry[]; // All non-file FormData text fields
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
  failureType?: "conflict" | "replay_error";
  httpStatus?: number;
  conflictedAt: number;
  status: "unresolved" | "resolved";
  resolution?: "client_wins" | "server_wins" | "manual";
}

const SYNC_QUEUE_KEY = "pillar-sync-queue";
const SYNC_CONFLICTS_KEY = "pillar-sync-conflicts";
export const MAX_SYNC_RETRIES = 5;

type QueueListener = (queue: SyncOperation[]) => void;
const queueListeners = new Set<QueueListener>();

function notifyQueueListeners(queue: SyncOperation[]) {
  queueListeners.forEach((listener) => {
    try {
      listener(queue);
    } catch (err) {
      console.error("[Offline Sync] Error in queue listener:", err);
    }
  });

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("pillar:sync-queue", {
        detail: { count: queue.length },
      }),
    );
  }
}

/**
 * Adds a listener for changes to the offline sync queue.
 */
export function addSyncQueueListener(listener: QueueListener): () => void {
  queueListeners.add(listener);
  return () => {
    queueListeners.delete(listener);
  };
}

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

  let updatedQueue: SyncOperation[] = [];
  await update(SYNC_QUEUE_KEY, (queue: SyncOperation[] | undefined) => {
    updatedQueue = [...(queue || []), newOp];
    return updatedQueue;
  });
  notifyQueueListeners(updatedQueue);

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
  let updatedQueue: SyncOperation[] = [];
  await update(SYNC_QUEUE_KEY, (queue: SyncOperation[] | undefined) => {
    updatedQueue = (queue || []).filter((op) => op.id !== id);
    return updatedQueue;
  });
  notifyQueueListeners(updatedQueue);
}

/**
 * Increments the retry count for an operation if it fails.
 */
export async function incrementRetryCount(id: string): Promise<void> {
  let updatedQueue: SyncOperation[] = [];
  await update(SYNC_QUEUE_KEY, (queue: SyncOperation[] | undefined) => {
    updatedQueue = (queue || []).map((op) => {
      if (op.id === id) {
        return { ...op, retryCount: op.retryCount + 1 };
      }
      return op;
    });
    return updatedQueue;
  });
  notifyQueueListeners(updatedQueue);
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

let activeSyncPromise: Promise<void> | null = null;
let pendingSyncRequested = false;

export const _resetSyncMutexForTesting = () => {
  activeSyncPromise = null;
  pendingSyncRequested = false;
};

export const isSyncInProgress = (): boolean => {
  return activeSyncPromise !== null;
};

/**
 * Processes the queue sequentially with an asynchronous concurrency mutex.
 * Serializes concurrent execution from multiple online events, user clicks, or tabs.
 */
export async function processSyncQueue(
  apiClient: import("axios").AxiosInstance,
): Promise<void> {
  // If a sync is already running in this execution context, signal that another pass is requested and return active promise
  if (activeSyncPromise) {
    pendingSyncRequested = true;
    return activeSyncPromise;
  }

  // Cross-tab mutex via Web Locks API when available in browser
  if (
    typeof navigator !== "undefined" &&
    "locks" in navigator &&
    typeof navigator.locks?.request === "function"
  ) {
    activeSyncPromise = (async () => {
      try {
        await navigator.locks.request(
          "pillar-sync-queue-mutex",
          { ifAvailable: true },
          async (lock) => {
            if (!lock) {
              console.log(
                "[Offline Sync] Another tab is currently processing the sync queue.",
              );
              return;
            }
            await runSyncLoop(apiClient);
          },
        );
      } finally {
        activeSyncPromise = null;
      }
    })();
    return activeSyncPromise;
  }

  // In-memory mutex for single tab / Node / test environments
  activeSyncPromise = (async () => {
    try {
      await runSyncLoop(apiClient);
    } finally {
      activeSyncPromise = null;
    }
  })();

  return activeSyncPromise;
}

async function runSyncLoop(
  apiClient: import("axios").AxiosInstance,
): Promise<void> {
  do {
    pendingSyncRequested = false;
    await executeSyncQueue(apiClient);
  } while (pendingSyncRequested);
}

async function executeSyncQueue(
  apiClient: import("axios").AxiosInstance,
): Promise<void> {
  const queue = await getSyncQueue();
  if (queue.length === 0) return;

  console.log(`Processing ${queue.length} offline operations...`);

  // Sort by creation time to maintain operation order
  queue.sort((a, b) => a.createdAt - b.createdAt);

  for (const op of queue) {
    // Re-verify operation is still in the queue before processing (avoids duplicate processing if dequeued)
    const currentQueue = await getSyncQueue();
    if (!currentQueue.some((item) => item.id === op.id)) {
      continue;
    }

    try {
      let requestData = op.data;

      const hasFiles = (op.files && op.files.length > 0) || !!op.fileData;
      const hasFormDataFields =
        op.formDataFields && op.formDataFields.length > 0;

      // Handle reconstruction of multipart/form-data
      if (hasFiles || hasFormDataFields) {
        const formData = new FormData();

        // 1. Reconstruct all non-file text fields
        if (hasFormDataFields) {
          for (const field of op.formDataFields!) {
            formData.append(field.key, field.value);
          }
        } else if (op.data && typeof op.data === "object") {
          const dataObj = op.data as Record<string, unknown>;
          for (const [key, val] of Object.entries(dataObj)) {
            if (val !== undefined && val !== null) {
              if (Array.isArray(val)) {
                val.forEach((item) => formData.append(key, String(item)));
              } else {
                formData.append(key, String(val));
              }
            }
          }
        }

        // 2. Reconstruct all file attachments
        const filesToAppend =
          op.files && op.files.length > 0
            ? op.files
            : op.fileData
              ? [op.fileData]
              : [];

        for (const file of filesToAppend) {
          formData.append(file.fieldName, file.blob, file.fileName);
        }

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
          failureType: "conflict",
          httpStatus: 409,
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
        const respData = err.response.data as
          | { error?: { message?: string }; message?: string }
          | undefined;
        const failureMessage =
          respData?.error?.message ||
          respData?.message ||
          `Offline replay rejected with HTTP ${err.response.status}.`;

        console.warn(
          `[Offline Sync] Operation ${op.id} failed replay with HTTP ${err.response.status}. Moving to failed replay drawer.`,
        );
        await recordSyncConflict({
          operationId: op.id,
          url: op.url,
          method: op.method,
          clientData: op.data,
          serverData: err.response.data,
          clientUpdatedAt: op.baseUpdatedAt || op.clientUpdatedAt,
          failureType: "replay_error",
          httpStatus: err.response.status,
          message: failureMessage,
        });
        await dequeueSyncOperation(op.id);
      } else if (op.retryCount + 1 >= MAX_SYNC_RETRIES) {
        console.warn(
          `[Offline Sync] Operation ${op.id} exceeded ${MAX_SYNC_RETRIES} replay attempts. Moving to failed replay drawer.`,
        );
        await recordSyncConflict({
          operationId: op.id,
          url: op.url,
          method: op.method,
          clientData: op.data,
          serverData: err.response?.data,
          clientUpdatedAt: op.baseUpdatedAt || op.clientUpdatedAt,
          failureType: "replay_error",
          httpStatus: err.response?.status,
          message:
            err.message ||
            `Offline replay failed after ${MAX_SYNC_RETRIES} attempts.`,
        });
        await dequeueSyncOperation(op.id);
      } else {
        await incrementRetryCount(op.id);
      }
    }
  }
}
