import { describe, it, expect, beforeEach } from "vitest";
import {
  useCustomerAuthStore,
  isTokenExpired,
} from "@/features/portals/customer/stores/customerAuth.store";

describe("useCustomerAuthStore", () => {
  beforeEach(() => {
    useCustomerAuthStore.setState({
      customer: null,
      token: null,
      tenantId: null,
      isAuthenticated: false,
      isLoading: false,
    });
  });

  const createMockJwt = (payload: Record<string, unknown>): string => {
    const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const body = btoa(JSON.stringify(payload));
    return `${header}.${body}.signature`;
  };

  it("should initialize with default unauthenticated state", () => {
    const state = useCustomerAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.token).toBeNull();
    expect(state.customer).toBeNull();
    expect(state.tenantId).toBeNull();
  });

  it("should correctly populate state on setCustomerAuth", () => {
    const customer = {
      id: "cust-1",
      email: "cust@example.com",
      firstName: "Jane",
      lastName: "Smith",
    };
    const token = createMockJwt({
      sub: "cust-1",
      tenantId: "tenant-999",
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

    useCustomerAuthStore
      .getState()
      .setCustomerAuth(customer, token, "tenant-999");

    const state = useCustomerAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.token).toBe(token);
    expect(state.tenantId).toBe("tenant-999");
    expect(state.customer?.firstName).toBe("Jane");
    expect(state.customer?.email).toBe("cust@example.com");
  });

  it("should derive tenantId from JWT payload if not explicitly passed", () => {
    const customer = {
      id: "cust-2",
      email: "alex@example.com",
      firstName: "Alex",
      lastName: "Doe",
    };
    const token = createMockJwt({
      sub: "cust-2",
      tenantId: "tenant-jwt-derived",
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

    useCustomerAuthStore.getState().setCustomerAuth(customer, token);

    const state = useCustomerAuthStore.getState();
    expect(state.tenantId).toBe("tenant-jwt-derived");
    expect(state.isAuthenticated).toBe(true);
  });

  it("should update customer profile with setCustomer", () => {
    useCustomerAuthStore.setState({
      customer: {
        id: "cust-1",
        email: "old@example.com",
        firstName: "Old",
        lastName: "Name",
      },
      token: "tok",
      tenantId: "t-1",
      isAuthenticated: true,
    });

    useCustomerAuthStore.getState().setCustomer({
      id: "cust-1",
      email: "new@example.com",
      firstName: "New",
      lastName: "Name",
      phone: "+1234567890",
    });

    const state = useCustomerAuthStore.getState();
    expect(state.customer?.email).toBe("new@example.com");
    expect(state.customer?.firstName).toBe("New");
    expect(state.customer?.phone).toBe("+1234567890");
  });

  it("should clear state on logout", () => {
    useCustomerAuthStore.setState({
      customer: {
        id: "cust-1",
        email: "test@example.com",
        firstName: "Test",
        lastName: "User",
      },
      token: "some-token",
      tenantId: "tenant-1",
      isAuthenticated: true,
      isLoading: false,
    });

    useCustomerAuthStore.getState().logout();

    const state = useCustomerAuthStore.getState();
    expect(state.isAuthenticated).toBe(false);
    expect(state.customer).toBeNull();
    expect(state.token).toBeNull();
    expect(state.tenantId).toBeNull();
  });

  describe("isTokenExpired", () => {
    it("returns false for non-expired tokens", () => {
      const activeToken = createMockJwt({
        exp: Math.floor(Date.now() / 1000) + 3600, // +1 hour
      });
      expect(isTokenExpired(activeToken)).toBe(false);
    });

    it("returns true for expired tokens", () => {
      const expiredToken = createMockJwt({
        exp: Math.floor(Date.now() / 1000) - 3600, // -1 hour
      });
      expect(isTokenExpired(expiredToken)).toBe(true);
    });

    it("returns true for tokens without exp claim", () => {
      const noExpToken = createMockJwt({ sub: "123" });
      expect(isTokenExpired(noExpToken)).toBe(true);
    });

    it("returns true for malformed tokens", () => {
      expect(isTokenExpired("invalid.token")).toBe(true);
      expect(isTokenExpired("random-string")).toBe(true);
      expect(isTokenExpired("")).toBe(true);
    });
  });
});
