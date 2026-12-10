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
import {
  OFFLINE_ACTION_REQUIRED_MESSAGE,
  OFFLINE_BLOCKED_EVENT,
  OfflineMutationBlockedError,
  isOfflineQueueableRequest,
  normalizeOfflineApiPath,
} from "@/lib/offline/offline-policy";

type RequestInterceptorCallback = (
  config: Record<string, unknown>,
) => Promise<unknown> | unknown;
type ErrorInterceptorCallback = (error: unknown) => Promise<unknown>;

describe("Offline Interceptor - FormData Serialization & Response Standardization (P1-07)", () => {
  const [requestFulfilledHandler] = ((api.interceptors.request.use as Mock).mock
    .calls[0] || []) as [RequestInterceptorCallback];
  const [, responseErrorHandler] = ((api.interceptors.response.use as Mock).mock
    .calls[0] || []) as [unknown, ErrorInterceptorCallback];

  beforeEach(() => {
    inMemoryIdb.clear();
    vi.clearAllMocks();
    _resetSyncMutexForTesting();
    Object.defineProperty(window.navigator, "onLine", {
      value: true,
      configurable: true,
    });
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

  describe("[UX-01] Strict Field-Ops Offline Allowlist & Fail-Fast Rejection", () => {
    it("normalizes origins, /api/v1 prefixes, query strings, and trailing slashes", () => {
      expect(
        normalizeOfflineApiPath(
          "https://api.pillar.example/api/v1/Daily-Reports/?draft=true",
        ),
      ).toBe("/daily-reports");
      expect(normalizeOfflineApiPath("/api/v1/finance/invoices/")).toBe(
        "/finance/invoices",
      );
    });

    it("permits only allowlisted idempotent field-ops routes", () => {
      expect(isOfflineQueueableRequest("POST", "/daily-reports")).toBe(true);
      expect(isOfflineQueueableRequest("PATCH", "/daily-reports/dr-1")).toBe(
        true,
      );
      expect(isOfflineQueueableRequest("POST", "/photos/upload")).toBe(true);
      expect(isOfflineQueueableRequest("POST", "/projects/p-1/photos")).toBe(
        true,
      );
      expect(isOfflineQueueableRequest("PATCH", "/photos/ph-1")).toBe(true);
      expect(isOfflineQueueableRequest("POST", "/field-ops/punch-list")).toBe(
        true,
      );
      expect(isOfflineQueueableRequest("POST", "/safety-incidents")).toBe(true);
      expect(
        isOfflineQueueableRequest("PATCH", "/safety-checklists/sc-1/items/i-1"),
      ).toBe(true);
      expect(
        isOfflineQueueableRequest("PATCH", "/fip-checklists/fip-1/items/i-1"),
      ).toBe(true);
      expect(isOfflineQueueableRequest("POST", "/tool-box-talks")).toBe(true);
      expect(
        isOfflineQueueableRequest("POST", "/projects/p-1/concrete-pours"),
      ).toBe(true);
      expect(isOfflineQueueableRequest("PATCH", "/tasks/task-1/progress")).toBe(
        true,
      );
      expect(isOfflineQueueableRequest("POST", "/timecards/clock-in")).toBe(
        true,
      );
      expect(
        isOfflineQueueableRequest("POST", "/timecards/clock-out/entry-1"),
      ).toBe(true);
    });

    it("rejects non-allowlisted financial, auth, RBAC, procurement, AI, and DELETE routes", () => {
      const blockedCases: Array<[string, string]> = [
        ["POST", "/finance/invoices"],
        ["POST", "/finance/ledger"],
        ["POST", "/expenses"],
        ["PATCH", "/budget/b-1"],
        ["POST", "/change-orders"],
        ["POST", "/purchase-orders"],
        ["PATCH", "/members/m-1/role"],
        ["POST", "/invitations"],
        ["POST", "/auth/login"],
        ["POST", "/auth/register"],
        ["POST", "/billing/checkout"],
        ["POST", "/check-runs"],
        ["POST", "/payment-applications"],
        ["POST", "/tax/calculate"],
        ["POST", "/approvals/req-1/approve"],
        ["POST", "/daily-reports/projects/p-1/executive-summary"],
        ["POST", "/daily-reports/dr-1/sign-off"],
        ["POST", "/tasks/bulk-import"],
        ["DELETE", "/daily-reports/dr-1"],
        ["DELETE", "/field-ops/punch-list/1"],
      ];

      for (const [method, url] of blockedCases) {
        expect(isOfflineQueueableRequest(method, url)).toBe(false);
      }
    });

    it("fails fast without queuing or spoofing 200 OK for /finance, /members, and /auth mutations offline", async () => {
      const blockedEvents: unknown[] = [];
      const eventHandler = (e: Event) => {
        blockedEvents.push((e as CustomEvent).detail);
      };
      window.addEventListener(OFFLINE_BLOCKED_EVENT, eventHandler);

      try {
        const sensitiveMutations = [
          { method: "POST", url: "/finance/invoices", data: { total: 5000 } },
          { method: "PATCH", url: "/members/m-42", data: { role: "ADMIN" } },
          {
            method: "POST",
            url: "/auth/login",
            data: { email: "a@b.com", password: "secret" },
          },
          { method: "POST", url: "/change-orders", data: { amount: 12000 } },
          { method: "DELETE", url: "/field-ops/punch-list/p-9" },
        ];

        for (const req of sensitiveMutations) {
          let caught: unknown;
          try {
            await responseErrorHandler({
              response: undefined,
              config: {
                url: req.url,
                method: req.method,
                headers: {},
                data: req.data,
              },
            });
          } catch (err) {
            caught = err;
          }

          expect(caught).toBeInstanceOf(OfflineMutationBlockedError);
          expect((caught as Error).message).toBe(
            OFFLINE_ACTION_REQUIRED_MESSAGE,
          );
        }

        const queue = await getSyncQueue();
        expect(queue).toHaveLength(0);
        expect(blockedEvents).toHaveLength(sensitiveMutations.length);
      } finally {
        window.removeEventListener(OFFLINE_BLOCKED_EVENT, eventHandler);
      }
    });

    it("queues allowlisted daily report and timecard mutations when offline", async () => {
      const dailyReportResult = (await responseErrorHandler({
        response: undefined,
        config: {
          url: "/daily-reports",
          method: "POST",
          headers: {},
          data: { projectId: "proj-1", notes: "Poured footing section B" },
        },
      })) as { data: { offline: boolean; success: boolean } };

      const clockInResult = (await responseErrorHandler({
        response: undefined,
        config: {
          url: "/timecards/clock-in",
          method: "POST",
          headers: {},
          data: { projectId: "proj-1" },
        },
      })) as { data: { offline: boolean; success: boolean } };

      expect(dailyReportResult.data.offline).toBe(true);
      expect(clockInResult.data.offline).toBe(true);

      const queue = await getSyncQueue();
      expect(queue).toHaveLength(2);
      expect(queue.map((op) => op.url)).toEqual([
        "/daily-reports",
        "/timecards/clock-in",
      ]);
    });

    it("blocks non-allowlisted mutations at request time when navigator.onLine is false", async () => {
      Object.defineProperty(window.navigator, "onLine", {
        value: false,
        configurable: true,
      });

      await expect(
        requestFulfilledHandler({
          url: "/finance/check-runs",
          method: "POST",
          headers: {},
          data: { amount: 15000 },
        }),
      ).rejects.toThrow(OFFLINE_ACTION_REQUIRED_MESSAGE);
    });
  });
});
