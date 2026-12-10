import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from "@testing-library/react";
import type { AxiosInstance } from "axios";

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
  getUnresolvedConflicts,
  processSyncQueue,
  MAX_SYNC_RETRIES,
  _resetSyncMutexForTesting,
} from "@/lib/offline/sync-queue";
import {
  OFFLINE_ACTION_REQUIRED_MESSAGE,
  notifyOfflineActionBlocked,
} from "@/lib/offline/offline-policy";
import { NetworkStatus } from "@/components/ui/NetworkStatus";

describe("[UX-01] Failed Replay Queue & NetworkStatus UI", () => {
  beforeEach(() => {
    inMemoryIdb.clear();
    vi.clearAllMocks();
    _resetSyncMutexForTesting();
    Object.defineProperty(window.navigator, "onLine", {
      value: true,
      configurable: true,
    });
  });

  it("moves non-409 4xx replay errors into failed-replay conflicts instead of silently dropping them", async () => {
    await enqueueSyncOperation({
      url: "/daily-reports",
      method: "POST",
      headers: {},
      data: { projectId: "proj-1", notes: "Missing weather field" },
    });

    const mockApiClient = {
      request: vi.fn().mockRejectedValueOnce({
        response: {
          status: 422,
          data: { error: { message: "Weather condition is required" } },
        },
      }),
    } as unknown as AxiosInstance;

    await processSyncQueue(mockApiClient);

    expect(await getSyncQueue()).toHaveLength(0);

    const issues = await getUnresolvedConflicts();
    expect(issues).toHaveLength(1);
    expect(issues[0].failureType).toBe("replay_error");
    expect(issues[0].httpStatus).toBe(422);
    expect(issues[0].message).toBe("Weather condition is required");
    expect(issues[0].url).toBe("/daily-reports");
  });

  it("moves operations to failed-replay drawer once MAX_SYNC_RETRIES is exceeded", async () => {
    await enqueueSyncOperation({
      url: "/photos/ph-1",
      method: "PATCH",
      headers: {},
      data: { annotations: [] },
    });

    const mockApiClient = {
      request: vi.fn().mockRejectedValue({
        response: { status: 503, data: { message: "Service Unavailable" } },
        message: "Request failed with status code 503",
      }),
    } as unknown as AxiosInstance;

    for (let i = 0; i < MAX_SYNC_RETRIES; i++) {
      await processSyncQueue(mockApiClient);
    }

    expect(await getSyncQueue()).toHaveLength(0);
    const issues = await getUnresolvedConflicts();
    expect(issues).toHaveLength(1);
    expect(issues[0].failureType).toBe("replay_error");
    expect(issues[0].httpStatus).toBe(503);
  });

  it("renders persistent offline blocked banner and opens failed-replay conflict modal in NetworkStatus", async () => {
    await enqueueSyncOperation({
      url: "/daily-reports",
      method: "POST",
      headers: {},
      data: { notes: "Field entry" },
    });

    const failingApiClient = {
      request: vi.fn().mockRejectedValueOnce({
        response: {
          status: 400,
          data: { error: { message: "Invalid report date" } },
        },
      }),
    } as unknown as AxiosInstance;

    await processSyncQueue(failingApiClient);

    render(<NetworkStatus />);

    // Failed replay indicator should appear
    await waitFor(() => {
      expect(screen.getByText("Sync Attention Needed")).toBeTruthy();
      expect(screen.getByText("1 item failed or conflicted")).toBeTruthy();
    });

    // Trigger blocked non-allowlisted action banner
    act(() => {
      notifyOfflineActionBlocked({
        method: "POST",
        url: "/api/v1/finance/invoices",
      });
    });

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toContain(OFFLINE_ACTION_REQUIRED_MESSAGE);
      expect(alert.textContent).toContain("POST /finance/invoices");
    });

    // Dismiss blocked warning banner
    fireEvent.click(screen.getByLabelText("Dismiss offline warning"));
    expect(screen.queryByRole("alert")).toBeNull();

    // Open failed replay / conflict modal
    fireEvent.click(screen.getByRole("button", { name: "Resolve" }));

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeTruthy();
      expect(screen.getByText("Replay Failed (400)")).toBeTruthy();
      expect(screen.getByText("Invalid report date")).toBeTruthy();
      expect(
        screen.getByRole("button", { name: /Retry Replay/i }),
      ).toBeTruthy();
    });
  });
});
