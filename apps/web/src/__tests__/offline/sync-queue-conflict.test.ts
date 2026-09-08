import { describe, it, expect, vi, beforeEach } from "vitest";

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
} from "@/lib/offline/sync-queue";

describe("Offline Sync Queue Conflict Resolution Suite (Rank 18)", () => {
  beforeEach(() => {
    inMemoryIdb.clear();
    vi.clearAllMocks();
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
    };

    // @ts-expect-error - Mock AxiosInstance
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

    const mockApiClient = { request: vi.fn() };
    // @ts-expect-error - Mock AxiosInstance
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
    };

    // @ts-expect-error - Mock AxiosInstance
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
});
