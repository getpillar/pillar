import axios from "axios";
import { useAuthStore } from "@/features/auth";
import { enqueueSyncOperation } from "@/lib/offline/sync-queue";

export const api = axios.create({
  baseURL: "/api/v1",
  headers: { "Content-Type": "application/json" },
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  const { accessToken, currentTenantId } = useAuthStore.getState();
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  if (currentTenantId) config.headers["X-Tenant-ID"] = currentTenantId;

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

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    // Handle Offline / Network Error
    if (!error.response && error.config) {
      const config = error.config;
      const method = config.method?.toUpperCase();

      // If it's a mutating request, queue it for background sync
      if (["POST", "PUT", "PATCH", "DELETE"].includes(method || "")) {
        console.warn(
          "[Offline Sync] Queuing failed mutation:",
          method,
          config.url,
        );

        let fileData;
        if (config.data instanceof FormData) {
          // Simplistic FormData extraction for offline syncing.
          // In a production app, we would iterate entries and extract the Blob/File.
          for (const [key, value] of (
            config.data as unknown as FormData
          ).entries()) {
            if (typeof value !== "string") {
              fileData = {
                blob: value as Blob,
                fieldName: key,
                fileName: (value as File).name || "offline-file",
              };
            }
          }
        }

        const optimisticUpdatedAt = new Date().toISOString();
        const headers = sanitizeHeaders(config.headers);

        // Derive base snapshot updatedAt from payload or existing conditional headers
        const payloadUpdatedAt =
          config.data &&
          typeof config.data === "object" &&
          "updatedAt" in config.data
            ? String((config.data as Record<string, unknown>).updatedAt)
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
          data: config.data instanceof FormData ? undefined : config.data,
          fileData,
          clientUpdatedAt: optimisticUpdatedAt,
          baseUpdatedAt,
        });

        // Resolve optimistically with updatedAt timestamp to prevent UI errors
        return Promise.resolve({
          data: {
            success: true,
            offline: true,
            _optimistic: true,
            updatedAt: optimisticUpdatedAt,
          },
        });
      }
    }

    if (error.response?.status === 401) {
      const { updateTokens, logout } = useAuthStore.getState();
      if (!error.config._retry) {
        error.config._retry = true;
        try {
          const { data } = await axios.post(
            "/api/v1/auth/refresh",
            {},
            { withCredentials: true },
          );
          updateTokens({
            accessToken: data.data.accessToken,
          });
          error.config.headers.Authorization = `Bearer ${data.data.accessToken}`;
          return api(error.config);
        } catch {
          logout();
          window.location.href = "/login";
        }
      }
    }
    return Promise.reject(error);
  },
);
