import axios from "axios";
import { useAuthStore } from "@/features/auth/stores/auth.store";
import { enqueueSyncOperation } from "../offline/sync-queue";

export const api = axios.create({
  baseURL: "/api/v1",
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  const { accessToken, currentTenantId } = useAuthStore.getState();
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  if (currentTenantId) config.headers["X-Tenant-ID"] = currentTenantId;
  return config;
});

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

        await enqueueSyncOperation({
          url: config.url || "",
          method: method as "POST" | "PUT" | "PATCH" | "DELETE",
          headers: config.headers as Record<string, string>,
          data: config.data instanceof FormData ? undefined : config.data,
          fileData,
        });

        // Resolve optimistically to prevent UI from throwing an error
        return Promise.resolve({
          data: { success: true, offline: true, _optimistic: true },
        });
      }
    }

    if (error.response?.status === 401) {
      const { refreshToken, updateTokens, logout } = useAuthStore.getState();
      if (refreshToken && !error.config._retry) {
        error.config._retry = true;
        try {
          const { data } = await axios.post("/api/v1/auth/refresh", {
            refreshToken,
          });
          updateTokens({
            accessToken: data.data.accessToken,
            refreshToken: data.data.refreshToken,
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
