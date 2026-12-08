import { useEffect, useState, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { pillarAIApi } from "@/lib/api/pillar-ai.api";
import { apiBaseUrl } from "@/lib/api/core";
import { pillarAIKeys } from "@/lib/query-keys";
import { useAuthStore } from "@/features/auth";

export interface PillarAISSECardEvent {
  type: string;
  cardId: string;
  tenantId: string;
  projectId?: string;
  severity: string;
  title: string;
}

export function usePillarAISSE() {
  const [isConnected, setIsConnected] = useState(false);
  const [latestEvent, setLatestEvent] = useState<PillarAISSECardEvent | null>(
    null,
  );
  const queryClient = useQueryClient();
  const eventSourceRef = useRef<EventSource | null>(null);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  useEffect(() => {
    if (!isAuthenticated) {
      setIsConnected(false);
      return;
    }

    let isSubscribed = true;

    async function initStream() {
      try {
        const { ticket } = await pillarAIApi.getStreamTicket();
        if (!isSubscribed) return;

        const streamUrl = `${apiBaseUrl}/pillar-ai/stream?ticket=${encodeURIComponent(ticket)}`;
        const es = new EventSource(streamUrl);
        eventSourceRef.current = es;

        es.onopen = () => {
          if (isSubscribed) setIsConnected(true);
        };

        es.onmessage = (event) => {
          if (!isSubscribed) return;
          try {
            const data = JSON.parse(event.data);
            if (data.type === "CONNECTED") {
              setIsConnected(true);
              return;
            }

            if (data.type === "NEW_INTELLIGENCE_CARD") {
              const cardEvent = data as PillarAISSECardEvent;
              setLatestEvent(cardEvent);

              // Invalidate React Query cards list cache for real-time updates
              queryClient.invalidateQueries({
                queryKey: pillarAIKeys.cards(),
              });
            }
          } catch {
            // Ignore parse errors (e.g. keepalive comments)
          }
        };

        es.onerror = () => {
          if (isSubscribed) {
            setIsConnected(false);
            es.close();
            // Retry after 5s
            setTimeout(initStream, 5000);
          }
        };
      } catch {
        if (isSubscribed) {
          setIsConnected(false);
          setTimeout(initStream, 10000);
        }
      }
    }

    initStream();

    return () => {
      isSubscribed = false;
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      setIsConnected(false);
    };
  }, [isAuthenticated, queryClient]);

  return {
    isConnected,
    latestEvent,
  };
}
