import { get, update } from "idb-keyval";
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
}

const SYNC_QUEUE_KEY = "pillar-sync-queue";

/**
 * Adds an API operation to the IndexedDB sync queue.
 * Useful when the device is offline or when an optimistic update fails due to network.
 */
export async function enqueueSyncOperation(
  op: Omit<SyncOperation, "id" | "createdAt" | "retryCount">,
) {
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
  if ("serviceWorker" in navigator && "SyncManager" in window) {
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
export async function dequeueSyncOperation(id: string) {
  await update(SYNC_QUEUE_KEY, (queue: SyncOperation[] | undefined) => {
    return (queue || []).filter((op) => op.id !== id);
  });
}

/**
 * Increments the retry count for an operation if it fails.
 */
export async function incrementRetryCount(id: string) {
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
 * Processes the queue sequentially.
 * Used when the application comes back online.
 */
export async function processSyncQueue(
  apiClient: import("axios").AxiosInstance,
) {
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

      // If it's a 4xx error (e.g. bad request), we probably shouldn't retry it blindly,
      // but for network errors (no response), we increment and keep it.
      if (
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
