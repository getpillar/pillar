import { describe, it, expect, beforeEach, vi } from "vitest";
import { useAuthStore } from "@/features/auth";
import { queryClient, REACT_QUERY_CACHE_KEY } from "@/lib/query-client";

const idbDelMock = vi.fn(async () => undefined);
vi.mock("idb-keyval", () => ({
  get: vi.fn(async () => undefined),
  set: vi.fn(async () => undefined),
  del: (...args: unknown[]) => idbDelMock(...(args as [])),
}));

describe("authStore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    // Reset state before each test
    useAuthStore.setState({
      user: null,
      currentTenantId: null,
      isAuthenticated: false,
      isLoading: false,
      hasSession: false,
      accessToken: null,
      memberships: [],
    });
  });

  it("should initialize with null user, empty memberships, and not authenticated", () => {
    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.isAuthenticated).toBe(false);
    expect(state.memberships).toEqual([]);
  });

  it("should login correctly and populate memberships", () => {
    const mockUser = {
      id: "1",
      email: "test@example.com",
      name: "Test User",
      memberships: [
        {
          tenantId: "tenant-1",
          role: "owner",
          tenant: { id: "tenant-1", name: "Acme Corp", slug: "acme" },
        },
        {
          tenantId: "tenant-2",
          role: "member",
          tenant: { id: "tenant-2", name: "Beta LLC", slug: "beta" },
        },
      ],
    };

    useAuthStore
      .getState()
      .setAuth(mockUser, { accessToken: "access-token-123" }, "tenant-1");

    const state = useAuthStore.getState();
    expect(state.user).toEqual(mockUser);
    expect(state.currentTenantId).toBe("tenant-1");
    expect(state.accessToken).toBe("access-token-123");
    expect(state.isAuthenticated).toBe(true);
    expect(state.memberships).toHaveLength(2);
    expect(state.memberships[0]).toEqual({
      tenantId: "tenant-1",
      tenantName: "Acme Corp",
      tenantSlug: "acme",
      role: "owner",
    });
    expect(state.memberships[1]).toEqual({
      tenantId: "tenant-2",
      tenantName: "Beta LLC",
      tenantSlug: "beta",
      role: "member",
    });
  });

  it("should switch tenant successfully", async () => {
    const { authApi } = await import("@/lib/api/auth.api");
    const mockSwitchResponse = {
      data: {
        success: true,
        data: {
          tenantId: "tenant-2",
          membership: { tenantId: "tenant-2", role: "admin" },
          tokens: { accessToken: "new-access-token-456", expiresIn: 900 },
        },
      },
    };

    // Mock authApi.switchTenant
    authApi.switchTenant = () =>
      Promise.resolve(mockSwitchResponse) as unknown as ReturnType<
        typeof authApi.switchTenant
      >;

    useAuthStore.setState({
      currentTenantId: "tenant-1",
      accessToken: "old-token",
      memberships: [
        { tenantId: "tenant-1", tenantName: "Org 1", role: "owner" },
        { tenantId: "tenant-2", tenantName: "Org 2", role: "admin" },
      ],
    });

    await useAuthStore.getState().switchTenant("tenant-2");

    const state = useAuthStore.getState();
    expect(state.currentTenantId).toBe("tenant-2");
    expect(state.accessToken).toBe("new-access-token-456");
  });

  it("should logout correctly and clear memberships", () => {
    const mockUser = { id: "1", email: "test@example.com", name: "Test User" };
    useAuthStore
      .getState()
      .setAuth(mockUser, { accessToken: "access-token-123" }, "tenant-1");

    useAuthStore.getState().logout();

    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.currentTenantId).toBeNull();
    expect(state.accessToken).toBeNull();
    expect(state.isAuthenticated).toBe(false);
    expect(state.hasSession).toBe(false);
    expect(state.memberships).toEqual([]);
  });

  it("never persists accessToken (JWT) to sessionStorage or localStorage (SEC-08)", () => {
    const mockUser = {
      id: "1",
      email: "test@example.com",
      name: "Test User",
    };
    useAuthStore
      .getState()
      .setAuth(mockUser, { accessToken: "secret.jwt.token" }, "tenant-1", [
        { tenantId: "tenant-1", tenantName: "Acme", role: "owner" },
      ]);

    const rawSession = sessionStorage.getItem("pillar-auth");
    expect(rawSession).toBeTruthy();
    expect(rawSession).not.toContain("secret.jwt.token");
    expect(rawSession).not.toContain("accessToken");
    const parsed = JSON.parse(rawSession!);
    expect(parsed.state.accessToken).toBeUndefined();
    expect(parsed.state.currentTenantId).toBe("tenant-1");
    expect(parsed.state.hasSession).toBe(true);
    expect(localStorage.getItem("pillar-auth")).toBeNull();
  });

  it("purges Workbox API caches, React Query cache, and IndexedDB caches on logout (SEC-08)", async () => {
    const deleteCacheMock = vi.fn(async () => true);
    const keysMock = vi.fn(async () => ["api-cache", "google-fonts-cache"]);
    Object.defineProperty(window, "caches", {
      configurable: true,
      value: {
        keys: keysMock,
        delete: deleteCacheMock,
      },
    });

    queryClient.setQueryData(["projects", "list"], [{ id: "p-1" }]);
    expect(queryClient.getQueryData(["projects", "list"])).toBeDefined();

    useAuthStore
      .getState()
      .setAuth(
        { id: "1", email: "test@example.com", name: "Test User" },
        { accessToken: "secret.jwt" },
        "tenant-1",
      );

    useAuthStore.getState().logout();

    await vi.waitFor(() => {
      expect(deleteCacheMock).toHaveBeenCalledWith("api-cache");
    });
    expect(deleteCacheMock).not.toHaveBeenCalledWith("google-fonts-cache");
    expect(queryClient.getQueryData(["projects", "list"])).toBeUndefined();
    expect(idbDelMock).toHaveBeenCalledWith(REACT_QUERY_CACHE_KEY);
    expect(idbDelMock).toHaveBeenCalledWith("pillar-sync-queue");
    expect(idbDelMock).toHaveBeenCalledWith("pillar-sync-conflicts");
  });

  it("purges cached API/query data when switching tenants (SEC-08)", async () => {
    const { authApi } = await import("@/lib/api/auth.api");
    authApi.switchTenant = vi.fn().mockResolvedValue({
      data: {
        success: true,
        data: {
          tenantId: "tenant-2",
          membership: { tenantId: "tenant-2", role: "admin" },
          tokens: { accessToken: "tenant-2-jwt", expiresIn: 900 },
        },
      },
    }) as unknown as typeof authApi.switchTenant;

    const deleteCacheMock = vi.fn(async () => true);
    Object.defineProperty(window, "caches", {
      configurable: true,
      value: {
        keys: vi.fn(async () => ["api-cache"]),
        delete: deleteCacheMock,
      },
    });

    queryClient.setQueryData(["projects", "list"], [{ id: "tenant-1-proj" }]);
    useAuthStore.setState({
      currentTenantId: "tenant-1",
      accessToken: "tenant-1-jwt",
      hasSession: true,
    });

    await useAuthStore.getState().switchTenant("tenant-2");

    expect(queryClient.getQueryData(["projects", "list"])).toBeUndefined();
    expect(idbDelMock).toHaveBeenCalledWith(REACT_QUERY_CACHE_KEY);
    expect(deleteCacheMock).toHaveBeenCalledWith("api-cache");
  });
});
