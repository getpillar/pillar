import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { notificationsApi } from "@/lib/api/notifications.api";
import { notificationKeys, budgetKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/features/auth";

export function useNotificationStream() {
  const queryClient = useQueryClient();
  const { accessToken } = useAuthStore();
  const lastEventIdRef = useRef<string | undefined>(undefined);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  useEffect(() => {
    if (!accessToken) return;

    let eventSource: EventSource | null = null;
    let isCancelled = false;

    const connectStream = async () => {
      try {
        const streamUrl = await notificationsApi.getStreamUrl(
          lastEventIdRef.current,
        );
        if (isCancelled) return;

        eventSource = new EventSource(streamUrl);

        const handleNotificationMsg = (data: {
          type?: string;
          notification?: { id: string };
          projectId?: string;
        }) => {
          if (data?.notification?.id) {
            lastEventIdRef.current = data.notification.id;
          }
          if (data?.type === "BULK_IMPORT_COMPLETED") {
            if (data.projectId) {
              queryClient.invalidateQueries({
                queryKey: ["budget", data.projectId],
              });
              queryClient.invalidateQueries({
                queryKey: budgetKeys.burndown(data.projectId),
              });
              queryClient.invalidateQueries({
                queryKey: budgetKeys.analytics(data.projectId),
              });
            }
            queryClient.invalidateQueries({ queryKey: budgetKeys.all });
          }
          queryClient.invalidateQueries({ queryKey: notificationKeys.count() });
          queryClient.invalidateQueries({ queryKey: notificationKeys.list() });
        };

        eventSource.onmessage = (event) => {
          if (event.lastEventId) {
            lastEventIdRef.current = event.lastEventId;
          }
          try {
            const data = JSON.parse(event.data);
            handleNotificationMsg(data);
          } catch {
            // Ignore format errors
          }
        };

        eventSource.addEventListener("notification", (event: MessageEvent) => {
          if (event.lastEventId) {
            lastEventIdRef.current = event.lastEventId;
          }
          try {
            const data = JSON.parse(event.data);
            handleNotificationMsg(data);
          } catch {
            // Ignore format errors
          }
        });

        eventSource.addEventListener("missed_truncated", () => {
          queryClient.invalidateQueries({ queryKey: notificationKeys.count() });
          queryClient.invalidateQueries({ queryKey: notificationKeys.list() });
        });

        eventSource.onerror = () => {
          if (eventSource) {
            eventSource.close();
            eventSource = null;
          }
          if (!isCancelled) {
            reconnectTimeoutRef.current = setTimeout(connectStream, 3000);
          }
        };
      } catch {
        if (!isCancelled) {
          reconnectTimeoutRef.current = setTimeout(connectStream, 5000);
        }
      }
    };

    connectStream();

    return () => {
      isCancelled = true;
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (eventSource) {
        eventSource.close();
      }
    };
  }, [accessToken, queryClient]);
}
