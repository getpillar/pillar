import { api } from "./core";

// Notifications API
export const notificationsApi = {
  list: (params?: Record<string, string>) =>
    api.get("/notifications", { params }),
  unreadCount: () => api.get("/notifications/unread-count"),
  markRead: (id: string) => api.post(`/notifications/${id}/read`),
  markAllRead: () => api.post("/notifications/read-all"),
  preferences: () => api.get("/notifications/preferences"),
  updatePreferences: (data: Record<string, unknown>) =>
    api.put("/notifications/preferences", data),
  getStreamUrl: (token: string) => `/api/v1/notifications/stream?token=${token}`,
};
