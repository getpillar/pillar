import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";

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

import { api } from "@/lib/api/core";
import {
  getSyncQueue,
  _resetSyncMutexForTesting,
} from "@/lib/offline/sync-queue";

type ErrorInterceptorCallback = (error: unknown) => Promise<unknown>;

describe("Offline Interceptor - FormData Serialization & Response Standardization (P1-07)", () => {
  const [, responseErrorHandler] = ((api.interceptors.response.use as Mock).mock
    .calls[0] || []) as [unknown, ErrorInterceptorCallback];

  beforeEach(() => {
    inMemoryIdb.clear();
    vi.clearAllMocks();
    _resetSyncMutexForTesting();
  });

  it("preserves non-file FormData text fields and multiple files in sync queue", async () => {
    const formData = new FormData();
    formData.append("title", "Inspect Excavation");
    formData.append("severity", "High");
    formData.append("location", "Sector 4");

    const file1 = new File(["dummy image 1"], "crack1.png", {
      type: "image/png",
    });
    const file2 = new File(["dummy image 2"], "crack2.png", {
      type: "image/png",
    });
    formData.append("attachments", file1);
    formData.append("attachments", file2);

    const offlineError = {
      // Offline network error has no error.response
      response: undefined,
      config: {
        url: "/field-ops/punch-list",
        method: "POST",
        headers: {
          "Content-Type": "multipart/form-data",
        },
        data: formData,
      },
    };

    const result = (await responseErrorHandler(offlineError)) as {
      data: {
        success: boolean;
        offline: boolean;
        _optimistic: boolean;
        updatedAt: string;
        data: {
          id: string;
          updatedAt: string;
          title: string;
          severity: string;
          location: string;
        };
      };
    };

    // 1. Check resolved response shape (guarantees res.data.data exists)
    expect(result.data.success).toBe(true);
    expect(result.data.offline).toBe(true);
    expect(result.data._optimistic).toBe(true);
    expect(result.data.updatedAt).toBeDefined();

    expect(result.data.data).toBeDefined();
    expect(result.data.data.id).toBeDefined();
    expect(result.data.data.title).toBe("Inspect Excavation");
    expect(result.data.data.severity).toBe("High");
    expect(result.data.data.location).toBe("Sector 4");

    // 2. Check IndexedDB queue persistence
    const queue = await getSyncQueue();
    expect(queue).toHaveLength(1);

    const queuedOp = queue[0];
    expect(queuedOp.url).toBe("/field-ops/punch-list");
    expect(queuedOp.method).toBe("POST");

    // Non-file FormData fields are NOT undefined
    expect(queuedOp.data).toEqual({
      title: "Inspect Excavation",
      severity: "High",
      location: "Sector 4",
    });

    // Form fields array preserves exact key-values
    expect(queuedOp.formDataFields).toEqual([
      { key: "title", value: "Inspect Excavation" },
      { key: "severity", value: "High" },
      { key: "location", value: "Sector 4" },
    ]);

    // Multiple file attachments are all preserved
    expect(queuedOp.files).toHaveLength(2);
    expect(queuedOp.files?.[0].fieldName).toBe("attachments");
    expect(queuedOp.files?.[0].fileName).toBe("crack1.png");
    expect(queuedOp.files?.[1].fieldName).toBe("attachments");
    expect(queuedOp.files?.[1].fileName).toBe("crack2.png");

    // Backwards-compatible fileData points to first file
    expect(queuedOp.fileData?.fileName).toBe("crack1.png");
  });

  it("handles JSON offline mutation and provides res.data.data standard contract", async () => {
    const offlineError = {
      response: undefined,
      config: {
        url: "/tasks/task-99",
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        data: {
          title: "Offline Renamed Task",
          status: "in_progress",
        },
      },
    };

    const result = (await responseErrorHandler(offlineError)) as {
      data: {
        success: boolean;
        offline: boolean;
        _optimistic: boolean;
        updatedAt: string;
        data: {
          id: string;
          updatedAt: string;
          title: string;
          status: string;
        };
      };
    };

    expect(result.data.success).toBe(true);
    expect(result.data.data).toBeDefined();
    expect(result.data.data.title).toBe("Offline Renamed Task");
    expect(result.data.data.status).toBe("in_progress");
    expect(result.data.data.updatedAt).toBe(result.data.updatedAt);

    const queue = await getSyncQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].data).toEqual({
      title: "Offline Renamed Task",
      status: "in_progress",
    });
  });

  it("does not enqueue GET requests when offline", async () => {
    const offlineGetError = {
      response: undefined,
      config: {
        url: "/tasks",
        method: "GET",
        headers: {},
      },
    };

    await expect(responseErrorHandler(offlineGetError)).rejects.toBe(
      offlineGetError,
    );

    const queue = await getSyncQueue();
    expect(queue).toHaveLength(0);
  });
});
