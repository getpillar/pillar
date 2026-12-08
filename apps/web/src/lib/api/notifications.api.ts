import { api, apiBaseUrl } from "@/lib/api/core";
import type {
  UpdateNotificationPreferenceInput,
  ReplaceNotificationPreferenceInput,
} from "@pillar/shared";

// Notifications API
export const notificationsApi = {
  list: (params?: Record<string, string>) =>
    api.get("/notifications", { params }),
  unreadCount: () => api.get("/notifications/unread-count"),
  markRead: (id: string) => api.post(`/notifications/${id}/read`),
  markAllRead: () => api.post("/notifications/read-all"),
  preferences: (userId?: string) =>
    api.get(
      userId
        ? `/notifications/preferences/${userId}`
        : "/notifications/preferences",
    ),
  updatePreferences: (
    data: UpdateNotificationPreferenceInput,
    userId?: string,
  ) =>
    api.patch(
      userId
        ? `/notifications/preferences/${userId}`
        : "/notifications/preferences",
      data,
    ),
  replacePreferences: (
    data: ReplaceNotificationPreferenceInput,
    userId?: string,
  ) =>
    api.put(
      userId
        ? `/notifications/preferences/${userId}`
        : "/notifications/preferences",
      data,
    ),
  resetPreferences: (userId?: string) =>
    api.delete(
      userId
        ? `/notifications/preferences/${userId}`
        : "/notifications/preferences",
    ),
  getStreamUrl: async (lastEventId?: string, limit?: number) => {
    const res = await api.post("/notifications/stream/ticket");
    const ticket = res.data.data.ticket;
    const params = new URLSearchParams({ ticket });
    if (lastEventId) params.append("lastEventId", lastEventId);
    if (limit) params.append("limit", limit.toString());
    return `${apiBaseUrl}/notifications/stream?${params.toString()}`;
  },
};
