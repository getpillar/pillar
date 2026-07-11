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
    });
  });

  it("should initialize with null user and not authenticated", () => {
    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.isAuthenticated).toBe(false);
  });

  it("should login correctly", () => {
    const mockUser = { id: "1", email: "test@example.com", name: "Test User" };

    useAuthStore
      .getState()
      .setAuth(
        mockUser,
        { accessToken: "access-token-123", refreshToken: "refresh-token" },
        "tenant-1",
      );

    const state = useAuthStore.getState();
    expect(state.user).toEqual(mockUser);
    expect(state.currentTenantId).toBe("tenant-1");
    expect(state.accessToken).toBe("access-token-123");
    expect(state.isAuthenticated).toBe(true);
  });

  it("should logout correctly", () => {
    const mockUser = { id: "1", email: "test@example.com", name: "Test User" };
    useAuthStore
      .getState()
      .setAuth(
        mockUser,
        { accessToken: "access-token-123", refreshToken: "refresh-token" },
        "tenant-1",
      );

    useAuthStore.getState().logout();

    const state = useAuthStore.getState();
    expect(state.user).toBeNull();
    expect(state.currentTenantId).toBeNull();
    expect(state.accessToken).toBeNull();
    expect(state.isAuthenticated).toBe(false);
  });
});
