import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import axios, {
  type InternalAxiosRequestConfig,
  type AxiosResponse,
  type AxiosError,
} from "axios";
import {
  api,
  refreshAuthToken,
  _resetRefreshPromiseForTesting,
} from "@/lib/api/core";
import { useAuthStore } from "@/features/auth";
import { useCustomerAuthStore } from "@/features/portals/customer/stores/customerAuth.store";

type InterceptorCallback<T> = (config: T) => T;
type ErrorInterceptorCallback = (error: unknown) => Promise<unknown>;

describe("API Core Client", () => {
  const requestInterceptor = (api.interceptors.request.use as Mock).mock
    .calls[0]?.[0] as InterceptorCallback<InternalAxiosRequestConfig>;
  const [, responseErrorHandler] = ((api.interceptors.response.use as Mock).mock
    .calls[0] || []) as [unknown, ErrorInterceptorCallback];

  const apiMock = api as unknown as Mock;

  beforeEach(() => {
    vi.clearAllMocks();
    _resetRefreshPromiseForTesting();
    useAuthStore.setState({
      accessToken: null,
      currentTenantId: null,
      user: null,
      isAuthenticated: false,
    });
    useCustomerAuthStore.setState({
      token: null,
      tenantId: null,
      customer: null,
      isAuthenticated: false,
    });
  });

  it("should have base URL configured", () => {
    expect(api.defaults.baseURL).toBeDefined();
  });

  describe("Request Interceptor", () => {
    it("should attach Authorization header and Tenant ID when present in store", () => {
      useAuthStore.setState({
        accessToken: "test-access-token",
        currentTenantId: "tenant-123",
      });

      const config = { headers: {} } as unknown as InternalAxiosRequestConfig;
      const modifiedConfig = requestInterceptor(config);

      expect(modifiedConfig.headers.Authorization).toBe(
        "Bearer test-access-token",
      );
      expect(modifiedConfig.headers["X-Tenant-ID"]).toBe("tenant-123");
    });

    it("should attach Idempotency-Key for POST requests when not explicitly provided", () => {
      const config = {
        method: "POST",
        headers: {},
      } as unknown as InternalAxiosRequestConfig;
      const modifiedConfig = requestInterceptor(config);

      expect(modifiedConfig.headers["Idempotency-Key"]).toBeDefined();
      expect(typeof modifiedConfig.headers["Idempotency-Key"]).toBe("string");
    });

    it("should preserve existing Idempotency-Key if already present", () => {
      const config = {
        method: "POST",
        headers: { "Idempotency-Key": "existing-key-456" },
      } as unknown as InternalAxiosRequestConfig;
      const modifiedConfig = requestInterceptor(config);

      expect(modifiedConfig.headers["Idempotency-Key"]).toBe(
        "existing-key-456",
      );
    });

    it("should attach Customer Token and Tenant ID for /customer/* requests", () => {
      useCustomerAuthStore.setState({
        token: "cust-token-abc",
        tenantId: "cust-tenant-123",
      });
      useAuthStore.setState({
        accessToken: "employee-token-xyz",
        currentTenantId: "employee-tenant-456",
      });

      const config = {
        url: "/customer/dashboard",
        headers: {},
      } as unknown as InternalAxiosRequestConfig;
      const modifiedConfig = requestInterceptor(config);

      expect(modifiedConfig.headers.Authorization).toBe(
        "Bearer cust-token-abc",
      );
      expect(modifiedConfig.headers["X-Tenant-ID"]).toBe("cust-tenant-123");
    });

    it("should not attach customer token to employee internal requests", () => {
      useCustomerAuthStore.setState({
        token: "cust-token-abc",
        tenantId: "cust-tenant-123",
      });
      useAuthStore.setState({
        accessToken: "employee-token-xyz",
        currentTenantId: "employee-tenant-456",
      });

      const config = {
        url: "/projects",
        headers: {},
      } as unknown as InternalAxiosRequestConfig;
      const modifiedConfig = requestInterceptor(config);

      expect(modifiedConfig.headers.Authorization).toBe(
        "Bearer employee-token-xyz",
      );
      expect(modifiedConfig.headers["X-Tenant-ID"]).toBe("employee-tenant-456");
    });
  });

  describe("Response 401 Interceptor & Refresh Concurrency Mutex", () => {
    it("should refresh token and retry single request on 401", async () => {
      vi.mocked(axios.post).mockResolvedValueOnce({
        data: {
          data: {
            accessToken: "refreshed-token-1",
          },
        },
      } as AxiosResponse);

      apiMock.mockResolvedValueOnce({
        data: { success: true, fromRetry: true },
      });

      const error = {
        response: { status: 401 },
        config: {
          url: "/projects",
          headers: {} as Record<string, string>,
        },
      };

      const result = await responseErrorHandler(error);

      expect(axios.post).toHaveBeenCalledTimes(1);
      expect(axios.post).toHaveBeenCalledWith(
        "/api/v1/auth/refresh",
        {},
        { withCredentials: true },
      );
      expect(useAuthStore.getState().accessToken).toBe("refreshed-token-1");
      expect(error.config.headers.Authorization).toBe(
        "Bearer refreshed-token-1",
      );
      expect(apiMock).toHaveBeenCalledWith(error.config);
      expect(result).toEqual({ data: { success: true, fromRetry: true } });
    });

    it("should deduplicate concurrent 401 errors into a single refresh request", async () => {
      let resolveRefresh: (val: unknown) => void;
      const refreshDeferred = new Promise<unknown>((resolve) => {
        resolveRefresh = resolve;
      });

      vi.mocked(axios.post).mockImplementationOnce(
        () => refreshDeferred as Promise<AxiosResponse>,
      );

      apiMock.mockImplementation((config: InternalAxiosRequestConfig) =>
        Promise.resolve({ data: { url: config.url, retried: true } }),
      );

      const err1 = {
        response: { status: 401 },
        config: { url: "/projects/1", headers: {} as Record<string, string> },
      };
      const err2 = {
        response: { status: 401 },
        config: { url: "/tasks/2", headers: {} as Record<string, string> },
      };
      const err3 = {
        response: { status: 401 },
        config: { url: "/budgets/3", headers: {} as Record<string, string> },
      };

      // Launch 3 simultaneous 401 responses
      const promise1 = responseErrorHandler(err1);
      const promise2 = responseErrorHandler(err2);
      const promise3 = responseErrorHandler(err3);

      // Verify that while refresh is in flight, axios.post was invoked exactly ONCE
      expect(axios.post).toHaveBeenCalledTimes(1);

      // Now resolve the single refresh request
      resolveRefresh!({
        data: {
          data: {
            accessToken: "shared-refreshed-token",
          },
        },
      });

      const [res1, res2, res3] = await Promise.all([
        promise1,
        promise2,
        promise3,
      ]);

      // Refresh endpoint was only called once
      expect(axios.post).toHaveBeenCalledTimes(1);
      expect(axios.post).toHaveBeenCalledWith(
        "/api/v1/auth/refresh",
        {},
        { withCredentials: true },
      );

      // Store updated with new token
      expect(useAuthStore.getState().accessToken).toBe(
        "shared-refreshed-token",
      );

      // All 3 requests had their Authorization header updated
      expect(err1.config.headers.Authorization).toBe(
        "Bearer shared-refreshed-token",
      );
      expect(err2.config.headers.Authorization).toBe(
        "Bearer shared-refreshed-token",
      );
      expect(err3.config.headers.Authorization).toBe(
        "Bearer shared-refreshed-token",
      );

      // All 3 requests were replayed through api(config)
      expect(apiMock).toHaveBeenCalledTimes(3);
      expect(res1).toEqual({ data: { url: "/projects/1", retried: true } });
      expect(res2).toEqual({ data: { url: "/tasks/2", retried: true } });
      expect(res3).toEqual({ data: { url: "/budgets/3", retried: true } });
    });

    it("should handle refresh failure by logging out and rejecting all concurrent requests", async () => {
      let rejectRefresh: (err: Error) => void;
      const refreshDeferred = new Promise<never>((_, reject) => {
        rejectRefresh = reject;
      });

      vi.mocked(axios.post).mockImplementationOnce(() => refreshDeferred);

      const logoutSpy = vi.spyOn(useAuthStore.getState(), "logout");

      const err1 = {
        response: { status: 401 },
        config: { url: "/projects/1", headers: {} as Record<string, string> },
      };
      const err2 = {
        response: { status: 401 },
        config: { url: "/tasks/2", headers: {} as Record<string, string> },
      };

      const promise1 = responseErrorHandler(err1);
      const promise2 = responseErrorHandler(err2);

      // Refresh was triggered only once
      expect(axios.post).toHaveBeenCalledTimes(1);

      // Fail the refresh
      rejectRefresh!(new Error("Refresh token expired or invalid"));

      const results = await Promise.allSettled([promise1, promise2]);

      expect(results[0].status).toBe("rejected");
      expect(results[1].status).toBe("rejected");
      expect(logoutSpy).toHaveBeenCalled();
    });

    it("should not attempt refresh if request URL is /auth/login or /auth/refresh", async () => {
      const loginErr = {
        response: { status: 401 },
        config: {
          url: "/api/v1/auth/login",
          headers: {} as Record<string, string>,
        },
      } as AxiosError;
      const refreshErr = {
        response: { status: 401 },
        config: {
          url: "/api/v1/auth/refresh",
          headers: {} as Record<string, string>,
        },
      } as AxiosError;

      await expect(responseErrorHandler(loginErr)).rejects.toBe(loginErr);
      await expect(responseErrorHandler(refreshErr)).rejects.toBe(refreshErr);

      expect(axios.post).not.toHaveBeenCalled();
    });

    it("should not attempt refresh if request already has _retry flag set", async () => {
      const retriedErr = {
        response: { status: 401 },
        config: {
          url: "/projects",
          _retry: true,
          headers: {} as Record<string, string>,
        },
      } as unknown as AxiosError;

      await expect(responseErrorHandler(retriedErr)).rejects.toBe(retriedErr);
      expect(axios.post).not.toHaveBeenCalled();
    });

    it("should not attempt refresh on 401 for /customer/* requests and should invalidate customer session", async () => {
      useCustomerAuthStore.setState({
        token: "cust-tok",
        isAuthenticated: true,
      });
      const customerLogoutSpy = vi.spyOn(
        useCustomerAuthStore.getState(),
        "logout",
      );

      const customerErr = {
        response: { status: 401 },
        config: {
          url: "/customer/dashboard",
          headers: {} as Record<string, string>,
        },
      } as AxiosError;

      await expect(responseErrorHandler(customerErr)).rejects.toBe(customerErr);
      expect(axios.post).not.toHaveBeenCalled();
      expect(customerLogoutSpy).toHaveBeenCalled();
    });

    it("should send X-Tenant-ID on /auth/refresh when currentTenantId is active (SEC-08)", async () => {
      useAuthStore.setState({
        accessToken: "expired-token",
        currentTenantId: "tenant-workspace-2",
      });

      vi.mocked(axios.post).mockResolvedValueOnce({
        data: {
          data: {
            accessToken: "refreshed-tenant-2-token",
          },
        },
      } as AxiosResponse);

      apiMock.mockResolvedValueOnce({
        data: { success: true },
      });

      const error = {
        response: { status: 401 },
        config: {
          url: "/projects",
          headers: {} as Record<string, string>,
        },
      };

      await responseErrorHandler(error);

      expect(axios.post).toHaveBeenCalledWith(
        "/api/v1/auth/refresh",
        {},
        {
          withCredentials: true,
          headers: { "X-Tenant-ID": "tenant-workspace-2" },
        },
      );
      expect(useAuthStore.getState().accessToken).toBe(
        "refreshed-tenant-2-token",
      );
    });

    it("refreshAuthToken preserves explicit tenantId override", async () => {
      vi.mocked(axios.post).mockResolvedValueOnce({
        data: {
          data: {
            accessToken: "explicit-tenant-token",
          },
        },
      } as AxiosResponse);

      const token = await refreshAuthToken("tenant-explicit-99");
      expect(token).toBe("explicit-tenant-token");
      expect(axios.post).toHaveBeenCalledWith(
        "/api/v1/auth/refresh",
        {},
        {
          withCredentials: true,
          headers: { "X-Tenant-ID": "tenant-explicit-99" },
        },
      );
    });
  });
});
