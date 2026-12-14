import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { AuthBootstrap } from "@/routes";
import { useAuthStore } from "@/features/auth";
import { authApi } from "@/lib/api";
import {
  refreshAuthToken,
  _resetRefreshPromiseForTesting,
} from "@/lib/api/core";

vi.mock("@/lib/api", () => ({
  authApi: {
    me: vi.fn(),
    logout: vi.fn(),
  },
}));

vi.mock("@/lib/api/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/core")>();
  return {
    ...actual,
    refreshAuthToken: vi.fn(),
  };
});

describe("AuthBootstrap — Cookie-Backed Silent Refresh (SEC-08)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetRefreshPromiseForTesting();
    useAuthStore.setState({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,
      hasSession: false,
      currentTenantId: null,
      memberships: [],
    });
  });

  it("does not call refreshAuthToken or authApi.me when there is no active session", () => {
    render(<AuthBootstrap />);

    expect(refreshAuthToken).not.toHaveBeenCalled();
    expect(authApi.me).not.toHaveBeenCalled();
    expect(useAuthStore.getState().isLoading).toBe(false);
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it("silently refreshes with active X-Tenant-ID and restores user profile on reload", async () => {
    (refreshAuthToken as Mock).mockImplementationOnce(async () => {
      useAuthStore.getState().updateTokens({ accessToken: "fresh-mem-jwt" });
      return "fresh-mem-jwt";
    });

    (authApi.me as Mock).mockResolvedValueOnce({
      data: {
        data: {
          id: "user-1",
          email: "owner@acme.com",
          name: "Owner",
          memberships: [
            {
              tenantId: "tenant-1",
              tenantName: "Org 1",
              role: "owner",
            },
            {
              tenantId: "tenant-2",
              tenantName: "Org 2",
              role: "admin",
            },
          ],
        },
      },
    });

    useAuthStore.setState({
      accessToken: null,
      user: null,
      hasSession: true,
      currentTenantId: "tenant-2",
      isLoading: true,
    });

    render(<AuthBootstrap />);

    await waitFor(() => {
      expect(refreshAuthToken).toHaveBeenCalledWith("tenant-2");
    });

    await waitFor(() => {
      expect(authApi.me).toHaveBeenCalledTimes(1);
    });

    await waitFor(() => {
      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.isLoading).toBe(false);
      expect(state.accessToken).toBe("fresh-mem-jwt");
      expect(state.currentTenantId).toBe("tenant-2");
      expect(state.user?.email).toBe("owner@acme.com");
    });
  });

  it("logs out cleanly when silent cookie refresh fails", async () => {
    (refreshAuthToken as Mock).mockRejectedValueOnce(
      new Error("Refresh token expired"),
    );

    useAuthStore.setState({
      accessToken: null,
      user: null,
      hasSession: true,
      currentTenantId: "tenant-2",
      isLoading: true,
    });

    render(<AuthBootstrap />);

    await waitFor(() => {
      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(false);
      expect(state.hasSession).toBe(false);
      expect(state.isLoading).toBe(false);
      expect(state.currentTenantId).toBeNull();
    });
  });

  it("retries once on transient 429/5xx refresh failures without destroying session state", async () => {
    vi.useFakeTimers();
    try {
      (refreshAuthToken as Mock)
        .mockRejectedValueOnce({
          response: { status: 429, headers: { "retry-after": "1" } },
        })
        .mockImplementationOnce(async () => {
          useAuthStore
            .getState()
            .updateTokens({ accessToken: "recovered-jwt" });
          return "recovered-jwt";
        });

      (authApi.me as Mock).mockResolvedValueOnce({
        data: {
          data: {
            id: "user-1",
            email: "owner@acme.com",
            name: "Owner",
            memberships: [
              {
                tenantId: "tenant-1",
                tenantName: "Org 1",
                role: "owner",
              },
            ],
          },
        },
      });

      useAuthStore.setState({
        accessToken: null,
        user: null,
        hasSession: true,
        currentTenantId: "tenant-1",
        isLoading: true,
      });

      render(<AuthBootstrap />);

      expect(refreshAuthToken).toHaveBeenCalledTimes(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1100);
      });

      expect(refreshAuthToken).toHaveBeenCalledTimes(2);
      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(true);
      expect(state.isLoading).toBe(false);
      expect(state.accessToken).toBe("recovered-jwt");
    } finally {
      vi.useRealTimers();
    }
  });

  it("logs out cleanly when transient retry is exhausted", async () => {
    vi.useFakeTimers();
    try {
      (refreshAuthToken as Mock).mockRejectedValue({
        response: { status: 503 },
      });

      useAuthStore.setState({
        accessToken: null,
        user: null,
        hasSession: true,
        currentTenantId: "tenant-1",
        isLoading: true,
      });

      render(<AuthBootstrap />);

      expect(refreshAuthToken).toHaveBeenCalledTimes(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });

      expect(refreshAuthToken).toHaveBeenCalledTimes(2);
      const state = useAuthStore.getState();
      expect(state.isAuthenticated).toBe(false);
      expect(state.hasSession).toBe(false);
      expect(state.isLoading).toBe(false);
      expect(state.currentTenantId).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
