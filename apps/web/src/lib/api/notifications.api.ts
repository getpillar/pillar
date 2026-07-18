import { api } from "@/lib/api/core";
import type { UpdateNotificationPreferenceInput } from "@pillar/shared";

// Notifications API
export const notificationsApi = {
  list: (params?: Record<string, string>) =>
    api.get("/notifications", { params }),
  unreadCount: () => api.get("/notifications/unread-count"),
  markRead: (id: string) => api.post(`/notifications/${id}/read`),
  markAllRead: () => api.post("/notifications/read-all"),
  preferences: () => api.get("/notifications/preferences"),
  updatePreferences: (data: UpdateNotificationPreferenceInput) =>
    api.put("/notifications/preferences", data),
  getStreamUrl: async () => {
    const res = await api.post("/notifications/stream/ticket");
    return `/api/v1/notifications/stream?ticket=${res.data.data.ticket}`;
  },
};
