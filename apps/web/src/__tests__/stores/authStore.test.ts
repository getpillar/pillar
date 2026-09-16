import { describe, it, expect, beforeEach } from "vitest";
import { useAuthStore } from "@/features/auth";

describe("authStore", () => {
  beforeEach(() => {
    // Reset state before each test
    useAuthStore.setState({
      user: null,
      currentTenantId: null,
      isAuthenticated: false,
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
    expect(state.memberships).toEqual([]);
  });
});
