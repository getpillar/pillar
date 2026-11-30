import { describe, it, expect, vi, beforeEach } from "vitest";
import type { AxiosInstance } from "axios";

// In-memory store for idb-keyval
const inMemoryIdb = new Map<string, unknown>();

vi.mock("idb-keyval", () => ({
  get: vi.fn(async (key: string) => inMemoryIdb.get(key)),
  set: vi.fn(async (key: string, val: unknown) => inMemoryIdb.set(key, val)),
  update: vi.fn(async (key: string, updater: (val: unknown) => unknown) => {
    const current = inMemoryIdb.get(key);
    const updated = updater(current);
    inMemoryIdb.set(key, updated);
    return updated;
  }),
}));

import {
  enqueueSyncOperation,
  getSyncQueue,
  processSyncQueue,
  recordSyncConflict,
  getSyncConflicts,
  getUnresolvedConflicts,
  resolveSyncConflict,
  dismissSyncConflict,
  clearSyncConflicts,
  addSyncConflictListener,
  _resetSyncMutexForTesting,
} from "@/lib/offline/sync-queue";

describe("Offline Sync Queue Conflict Resolution Suite (Rank 18)", () => {
  beforeEach(() => {
    inMemoryIdb.clear();
    vi.clearAllMocks();
    _resetSyncMutexForTesting();
  });

  it("enqueues an operation with client and base timestamps", async () => {
    const baseTime = "2026-09-08T09:00:00.000Z";
    const clientTime = "2026-09-08T09:30:00.000Z";

    const op = await enqueueSyncOperation({
      url: "/tasks/task-1",
      method: "PATCH",
      headers: {
        "If-Unmodified-Since": baseTime,
        "X-Base-Updated-At": baseTime,
      },
      data: { title: "Offline Update" },
      clientUpdatedAt: clientTime,
      baseUpdatedAt: baseTime,
    });

    expect(op.id).toBeDefined();
    expect(op.clientUpdatedAt).toBe(clientTime);
    expect(op.baseUpdatedAt).toBe(baseTime);

    const queue = await getSyncQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].id).toBe(op.id);
  });

  it("records a conflict and notifies listeners", async () => {
    const listener = vi.fn();
    const unsubscribe = addSyncConflictListener(listener);

    const conflict = await recordSyncConflict({
      operationId: "op-123",
      url: "/tasks/task-1",
      method: "PATCH",
      clientData: { title: "My Edit" },
      serverData: { title: "Server Edit" },
      clientUpdatedAt: "2026-09-08T09:00:00.000Z",
      serverUpdatedAt: "2026-09-08T09:15:00.000Z",
      message: "Resource modified on server",
    });

    expect(conflict.id).toBeDefined();
    expect(conflict.status).toBe("unresolved");
    expect(listener).toHaveBeenCalledWith(expect.arrayContaining([conflict]));

    const unresolved = await getUnresolvedConflicts();
    expect(unresolved).toHaveLength(1);
    expect(unresolved[0].id).toBe(conflict.id);

    unsubscribe();
  });

  it("moves 409 Conflict operations out of the retry queue into the conflict store during processSyncQueue", async () => {
    await enqueueSyncOperation({
      url: "/tasks/task-conflict",
      method: "PATCH",
      headers: {
        "If-Unmodified-Since": "2026-09-08T08:00:00.000Z",
      },
      data: { title: "Conflicted Title" },
      baseUpdatedAt: "2026-09-08T08:00:00.000Z",
      clientUpdatedAt: "2026-09-08T08:30:00.000Z",
    });

    // Mock API client throwing 409 Conflict
    const mockApiClient = {
      request: vi.fn().mockRejectedValueOnce({
        response: {
          status: 409,
          data: {
            success: false,
            error: {
              code: "CONFLICT",
              message: "Resource has been modified since your last sync.",
              details: {
                serverUpdatedAt: "2026-09-08T09:00:00.000Z",
                currentData: { title: "Server Won Title" },
              },
            },
          },
        },
      }),
    } as unknown as AxiosInstance;

    await processSyncQueue(mockApiClient);

    // Operation must be removed from queue to prevent infinite retries
    const remainingQueue = await getSyncQueue();
    expect(remainingQueue).toHaveLength(0);

    // Conflict must be recorded
    const conflicts = await getSyncConflicts();
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].url).toBe("/tasks/task-conflict");
    expect(conflicts[0].serverUpdatedAt).toBe("2026-09-08T09:00:00.000Z");
    expect(conflicts[0].clientUpdatedAt).toBe("2026-09-08T08:00:00.000Z");
    expect(conflicts[0].status).toBe("unresolved");
  });

  it("resolves conflict with 'server_wins' by marking it resolved without re-executing", async () => {
    const conflict = await recordSyncConflict({
      operationId: "op-1",
      url: "/tasks/1",
      method: "PATCH",
      clientData: { title: "Client Title" },
      serverData: { title: "Server Title" },
    });

    const mockApiClient = { request: vi.fn() } as unknown as AxiosInstance;
    await resolveSyncConflict(
      conflict.id,
      "server_wins",
      undefined,
      mockApiClient,
    );

    expect(mockApiClient.request).not.toHaveBeenCalled();

    const unresolved = await getUnresolvedConflicts();
    expect(unresolved).toHaveLength(0);

    const all = await getSyncConflicts();
    expect(all[0].status).toBe("resolved");
    expect(all[0].resolution).toBe("server_wins");
  });

  it("resolves conflict with 'client_wins' by replaying mutation with X-Force-Override", async () => {
    const conflict = await recordSyncConflict({
      operationId: "op-2",
      url: "/tasks/2",
      method: "PATCH",
      clientData: { title: "Force Client Title" },
      serverData: { title: "Server Title" },
    });

    const mockApiClient = {
      request: vi.fn().mockResolvedValueOnce({ data: { success: true } }),
    } as unknown as AxiosInstance;

    await resolveSyncConflict(
      conflict.id,
      "client_wins",
      undefined,
      mockApiClient,
    );

    expect(mockApiClient.request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "/tasks/2",
        method: "PATCH",
        headers: expect.objectContaining({
          "X-Force-Override": "true",
        }),
        data: { title: "Force Client Title" },
      }),
    );

    const unresolved = await getUnresolvedConflicts();
    expect(unresolved).toHaveLength(0);
  });

  it("dismisses a conflict", async () => {
    const conflict = await recordSyncConflict({
      operationId: "op-3",
      url: "/rfis/1",
      method: "PATCH",
      clientData: { subject: "Sub" },
    });

    await dismissSyncConflict(conflict.id);
    const conflicts = await getSyncConflicts();
    expect(conflicts).toHaveLength(0);
  });

  it("clears all conflicts", async () => {
    await recordSyncConflict({
      operationId: "op-4",
      url: "/rfis/2",
      method: "PATCH",
    });
    await clearSyncConflicts();
    const conflicts = await getSyncConflicts();
    expect(conflicts).toHaveLength(0);
  });

  it("concurrency mutex prevents duplicate replay of operations during simultaneous sync calls", async () => {
    // Enqueue 2 operations
    await enqueueSyncOperation({
      url: "/tasks/task-1",
      method: "PATCH",
      headers: {},
      data: { title: "Op 1" },
    });
    await enqueueSyncOperation({
      url: "/tasks/task-2",
      method: "PATCH",
      headers: {},
      data: { title: "Op 2" },
    });

    let activeRequests = 0;
    let maxConcurrentRequests = 0;

    const mockApiClient = {
      request: vi.fn().mockImplementation(async () => {
        activeRequests++;
        maxConcurrentRequests = Math.max(maxConcurrentRequests, activeRequests);
        // Small delay to simulate in-flight network call
        await new Promise((r) => setTimeout(r, 20));
        activeRequests--;
        return { data: { success: true } };
      }),
    } as unknown as AxiosInstance;

    // Trigger multiple calls concurrently (e.g. online event + user retry click)
    const [res1, res2, res3] = await Promise.all([
      processSyncQueue(mockApiClient),
      processSyncQueue(mockApiClient),
      processSyncQueue(mockApiClient),
    ]);

    // All should resolve without error
    expect(res1).toBeUndefined();
    expect(res2).toBeUndefined();
    expect(res3).toBeUndefined();

    // The mock request must be called exactly 2 times (once per operation in queue, NO duplicates)
    expect(mockApiClient.request).toHaveBeenCalledTimes(2);
    expect(maxConcurrentRequests).toBe(1); // strictly sequential processing

    // Queue must be completely empty
    const remainingQueue = await getSyncQueue();
    expect(remainingQueue).toHaveLength(0);
  });

  it("reconstructs multipart FormData with multiple files and text fields upon replay", async () => {
    const blob1 = new Blob(["photo-data-1"], { type: "image/jpeg" });
    const blob2 = new Blob(["photo-data-2"], { type: "image/jpeg" });

    await enqueueSyncOperation({
      url: "/inspections/punch-list",
      method: "POST",
      headers: {},
      data: {
        title: "Punch List Item",
        category: "Safety",
      },
      formDataFields: [
        { key: "title", value: "Punch List Item" },
        { key: "category", value: "Safety" },
      ],
      files: [
        { fieldName: "photos", blob: blob1, fileName: "crack1.jpg" },
        { fieldName: "photos", blob: blob2, fileName: "crack2.jpg" },
      ],
    });

    let replayedData: unknown = null;
    const mockApiClient = {
      request: vi.fn().mockImplementation(async (config: { data: unknown }) => {
        replayedData = config.data;
        return { data: { success: true } };
      }),
    } as unknown as AxiosInstance;

    await processSyncQueue(mockApiClient);

    expect(mockApiClient.request).toHaveBeenCalledTimes(1);
    expect(replayedData).toBeInstanceOf(FormData);

    const formData = replayedData as FormData;
    expect(formData.get("title")).toBe("Punch List Item");
    expect(formData.get("category")).toBe("Safety");

    // Both files appended with fieldName "photos"
    const photos = formData.getAll("photos");
    expect(photos).toHaveLength(2);

    const remainingQueue = await getSyncQueue();
    expect(remainingQueue).toHaveLength(0);
  });
});
