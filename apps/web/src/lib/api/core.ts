import axios from "axios";
import { useAuthStore } from "@/features/auth";
import { useCustomerAuthStore } from "@/features/portals/customer/stores/customerAuth.store";
import {
  enqueueSyncOperation,
  type SyncFileEntry,
  type SyncFormFieldEntry,
} from "@/lib/offline/sync-queue";
import {
  isMutatingHttpMethod,
  isOfflineBlockedError,
  isOfflineQueueableRequest,
  notifyOfflineActionBlocked,
  OfflineMutationBlockedError,
} from "@/lib/offline/offline-policy";

const configuredApiOrigin = (import.meta.env.VITE_API_URL || "").replace(
  /\/+$/,
  "",
);

export const apiBaseUrl = configuredApiOrigin
  ? `${configuredApiOrigin}/api/v1`
  : "/api/v1";

function generateHexBytes(byteLength: number): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(byteLength);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  let out = "";
  for (let i = 0; i < byteLength * 2; i += 1) {
    out += Math.floor(Math.random() * 16).toString(16);
  }
  return out;
}

export function createBrowserTraceHeaders(): {
  traceparent: string;
  requestId: string;
} {
  const traceId = generateHexBytes(16);
  const spanId = generateHexBytes(8);
  const requestId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${generateHexBytes(6)}`;
  return {
    traceparent: `00-${traceId}-${spanId}-01`,
    requestId,
  };
}

export const api = axios.create({
  baseURL: apiBaseUrl,
  headers: { "Content-Type": "application/json" },
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  const requestUrl = config.url || "";
  const isCustomerEndpoint = requestUrl.startsWith("/customer");
  const isCustomerAuthEndpoint =
    requestUrl.startsWith("/customer/auth/login") ||
    requestUrl.startsWith("/customer/auth/register");

  if (isCustomerEndpoint && !isCustomerAuthEndpoint) {
    const { token, tenantId } = useCustomerAuthStore.getState();
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    if (tenantId && !config.headers["X-Tenant-ID"]) {
      config.headers["X-Tenant-ID"] = tenantId;
    }
  } else if (!isCustomerEndpoint) {
    const { accessToken, currentTenantId } = useAuthStore.getState();
    if (accessToken && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    if (currentTenantId && !config.headers["X-Tenant-ID"]) {
      config.headers["X-Tenant-ID"] = currentTenantId;
    }
  }

  // Propagate W3C traceparent and X-Request-ID for end-to-end web -> api -> worker -> ai correlation
  if (!config.headers.traceparent || !config.headers["X-Request-ID"]) {
    const { traceparent, requestId } = createBrowserTraceHeaders();
    if (!config.headers.traceparent) {
      config.headers.traceparent = traceparent;
    }
    if (!config.headers["X-Request-ID"] && !config.headers["x-request-id"]) {
      config.headers["X-Request-ID"] = requestId;
    }
  }

  // Auto-generate Idempotency-Key for POST mutations if not explicitly provided
  if (
    config.method?.toUpperCase() === "POST" &&
    !config.headers["Idempotency-Key"] &&
    !config.headers["idempotency-key"]
  ) {
    const key =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).substring(2, 15)}`;
    config.headers["Idempotency-Key"] = key;
  }

  // Fail fast before network timeout if browser is offline on a non-allowlisted mutation
  const requestMethod = config.method?.toUpperCase() || "";
  if (
    typeof navigator !== "undefined" &&
    navigator.onLine === false &&
    isMutatingHttpMethod(requestMethod) &&
    !isOfflineQueueableRequest(requestMethod, requestUrl)
  ) {
    const blockedError = new OfflineMutationBlockedError(
      requestMethod,
      requestUrl,
      config,
    );
    notifyOfflineActionBlocked({
      method: requestMethod,
      url: requestUrl,
      message: blockedError.message,
    });
    return Promise.reject(blockedError);
  }

  return config;
});

const sanitizeHeaders = (headers: unknown): Record<string, string> => {
  if (!headers || typeof headers !== "object") return {};

  const sanitized: Record<string, string> = {};
  const keysToRemove = [
    "authorization",
    "x-tenant-id",
    "content-type",
    "content-length",
    "accept",
  ];

  // Convert AxiosHeaders or similar to a plain object
  const headersRecord = headers as Record<string, unknown>;
  const headersObj =
    typeof headersRecord.toJSON === "function"
      ? headersRecord.toJSON()
      : headersRecord;

  for (const [key, value] of Object.entries(headersObj)) {
    if (
      !keysToRemove.includes(key.toLowerCase()) &&
      value !== undefined &&
      value !== null
    ) {
      sanitized[key] = String(value);
    }
  }

  return sanitized;
};

let refreshPromise: Promise<string> | null = null;

export const _resetRefreshPromiseForTesting = () => {
  refreshPromise = null;
};

/**
 * Refreshes the in-memory access token using the HttpOnly refreshToken cookie.
 * Deduplicates concurrent refresh calls and preserves the active X-Tenant-ID.
 */
export function refreshAuthToken(tenantId?: string | null): Promise<string> {
  if (!refreshPromise) {
    const activeTenantId =
      tenantId !== undefined
        ? tenantId
        : useAuthStore.getState().currentTenantId;

    const requestConfig = activeTenantId
      ? {
          withCredentials: true,
          headers: { "X-Tenant-ID": activeTenantId },
        }
      : { withCredentials: true };

    refreshPromise = axios
      .post(`${apiBaseUrl}/auth/refresh`, {}, requestConfig)
      .then((res) => {
        const newToken: string = res.data.data.accessToken;
        const { updateTokens } = useAuthStore.getState();
        updateTokens({
          accessToken: newToken,
        });
        return newToken;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (isOfflineBlockedError(error)) {
      return Promise.reject(error);
    }

    // Handle Offline / Network Error
    if (!error.response && error.config) {
      const config = error.config;
      const method = config.method?.toUpperCase() || "";

      // Fail fast for non-allowlisted mutations (financial, auth, RBAC, billing, etc.)
      if (isMutatingHttpMethod(method)) {
        if (!isOfflineQueueableRequest(method, config.url)) {
          const blockedError = new OfflineMutationBlockedError(
            method,
            config.url || "",
            config,
            error,
          );
          notifyOfflineActionBlocked({
            method,
            url: config.url || "",
            message: blockedError.message,
          });
          return Promise.reject(blockedError);
        }

        console.warn(
          "[Offline Sync] Queuing failed mutation:",
          method,
          config.url,
        );

        const files: SyncFileEntry[] = [];
        const formDataFields: SyncFormFieldEntry[] = [];
        const extractedFields: Record<string, unknown> = {};

        if (config.data instanceof FormData) {
          for (const [key, value] of (
            config.data as unknown as FormData
          ).entries()) {
            if (typeof value === "string") {
              formDataFields.push({ key, value });
              // eslint-disable-next-line security/detect-object-injection
              const existing = extractedFields[key];
              if (Array.isArray(existing)) {
                existing.push(value);
              } else if (existing !== undefined) {
                // eslint-disable-next-line security/detect-object-injection
                extractedFields[key] = [existing, value];
              } else {
                // eslint-disable-next-line security/detect-object-injection
                extractedFields[key] = value;
              }
            } else if (value && typeof value === "object") {
              const fileObj = value as File;
              files.push({
                fieldName: key,
                blob: value as Blob,
                fileName: fileObj.name || "offline-file",
              });
            }
          }
        }

        const optimisticUpdatedAt = new Date().toISOString();
        const headers = sanitizeHeaders(config.headers);

        // Derive base snapshot updatedAt from payload or existing conditional headers
        const payloadUpdatedAt =
          config.data &&
          typeof config.data === "object" &&
          !(config.data instanceof FormData) &&
          "updatedAt" in config.data
            ? String((config.data as Record<string, unknown>).updatedAt)
            : extractedFields["updatedAt"]
              ? String(extractedFields["updatedAt"])
              : undefined;

        const baseUpdatedAt =
          payloadUpdatedAt ||
          headers["if-unmodified-since"] ||
          headers["If-Unmodified-Since"] ||
          headers["x-base-updated-at"] ||
          headers["X-Base-Updated-At"] ||
          optimisticUpdatedAt;

        // Attach conditional headers for conflict detection upon reconnect
        if (
          !headers["If-Unmodified-Since"] &&
          !headers["if-unmodified-since"]
        ) {
          headers["If-Unmodified-Since"] = baseUpdatedAt;
        }
        if (!headers["X-Base-Updated-At"] && !headers["x-base-updated-at"]) {
          headers["X-Base-Updated-At"] = baseUpdatedAt;
        }

        await enqueueSyncOperation({
          url: config.url || "",
          method: method as "POST" | "PUT" | "PATCH" | "DELETE",
          headers,
          data: config.data instanceof FormData ? extractedFields : config.data,
          files: files.length > 0 ? files : undefined,
          fileData: files.length > 0 ? files[0] : undefined,
          formDataFields:
            formDataFields.length > 0 ? formDataFields : undefined,
          clientUpdatedAt: optimisticUpdatedAt,
          baseUpdatedAt,
        });

        const optimisticId =
          typeof crypto !== "undefined" &&
          typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `offline-${Date.now()}`;

        const optimisticPayload =
          config.data instanceof FormData
            ? extractedFields
            : typeof config.data === "object" && config.data !== null
              ? (config.data as Record<string, unknown>)
              : {};

        // Resolve optimistically with standard response shape including data.data
        return Promise.resolve({
          data: {
            success: true,
            offline: true,
            _optimistic: true,
            updatedAt: optimisticUpdatedAt,
            data: {
              id: optimisticId,
              updatedAt: optimisticUpdatedAt,
              ...optimisticPayload,
            },
          },
        });
      }
    }

    if (error.response?.status === 401 && error.config) {
      const config = error.config;
      const requestUrl = config.url || "";

      // Never attempt refresh for authentication endpoints (prevent loops) or customer portal endpoints
      if (
        requestUrl.includes("/auth/login") ||
        requestUrl.includes("/auth/refresh") ||
        requestUrl.includes("/customer")
      ) {
        if (requestUrl.includes("/customer")) {
          useCustomerAuthStore.getState().logout();
        }
        return Promise.reject(error);
      }

      if (!config._retry) {
        config._retry = true;

        try {
          const headerTenantId =
            typeof config.headers?.get === "function"
              ? (config.headers.get("X-Tenant-ID") as string | undefined)
              : (config.headers?.["X-Tenant-ID"] as string | undefined);
          const accessToken = await refreshAuthToken(
            headerTenantId ?? useAuthStore.getState().currentTenantId,
          );
          if (config.headers) {
            if (typeof config.headers.set === "function") {
              config.headers.set("Authorization", `Bearer ${accessToken}`);
            } else {
              config.headers.Authorization = `Bearer ${accessToken}`;
            }
          }
          return api(config);
        } catch {
          const { logout } = useAuthStore.getState();
          logout();
          try {
            if (
              typeof window !== "undefined" &&
              window.location.pathname !== "/login"
            ) {
              window.location.href = "/login";
            }
          } catch {
            // Ignore jsdom navigation restrictions
          }
        }
      }
    }

    return Promise.reject(error);
  },
);
