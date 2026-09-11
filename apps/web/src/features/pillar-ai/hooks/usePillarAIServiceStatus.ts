import { useQuery } from "@tanstack/react-query";
import {
  pillarAIApi,
  type PillarAIServiceHealth,
} from "@/lib/api/pillar-ai.api";

export interface PillarAIServiceStatus {
  status: "healthy" | "degraded" | "unavailable";
  statusLabel: string;
  isAvailable: boolean;
  isDegraded: boolean;
  isUnavailable: boolean;
  circuitBreakerState: "CLOSED" | "OPEN" | "HALF_OPEN" | "UNKNOWN";
  retryAfterSeconds: number | null;
  errorMessage: string | null;
  checkNow: () => void;
  isLoading: boolean;
  rawHealth: PillarAIServiceHealth | undefined;
}

export function usePillarAIServiceStatus(): PillarAIServiceStatus {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["pillar-ai", "service-health"],
    queryFn: () => pillarAIApi.getHealth(),
    refetchInterval: 30_000, // Background health probe every 30s
    staleTime: 15_000,
    retry: false, // Rapid outage detection without retry stalls
  });

  const rawHealth = data;
  const status = isError
    ? "unavailable"
    : data?.status || (isLoading ? "healthy" : "unavailable");

  const isAvailable =
    !isError &&
    status === "healthy" &&
    data?.available !== false &&
    data !== undefined;

  const isDegraded =
    !isError &&
    (status === "degraded" || data?.circuitBreaker?.state === "OPEN");

  const isUnavailable =
    isError ||
    status === "unavailable" ||
    (!isLoading && !isAvailable && !isDegraded);

  const statusLabel = isUnavailable
    ? "Unavailable"
    : isDegraded
      ? data?.circuitBreaker?.state === "OPEN"
        ? "Circuit Open (Cooling Down)"
        : "Degraded"
      : isLoading && !data
        ? "Checking..."
        : "Active";

  const circuitBreakerState =
    data?.circuitBreaker?.state || (isUnavailable ? "OPEN" : "CLOSED");

  const nextAttemptTime = data?.circuitBreaker?.nextAttemptTime;
  const retryAfterSeconds =
    nextAttemptTime && nextAttemptTime > Date.now()
      ? Math.ceil((nextAttemptTime - Date.now()) / 1000)
      : null;

  const errorMessage =
    data?.error ||
    (error instanceof Error ? error.message : null) ||
    (isDegraded
      ? "Upstream AI models are experiencing high latency or maintenance. Reasoning is temporarily paused."
      : null);

  return {
    status,
    statusLabel,
    isAvailable,
    isDegraded,
    isUnavailable,
    circuitBreakerState,
    retryAfterSeconds,
    errorMessage,
    checkNow: () => {
      refetch();
    },
    isLoading,
    rawHealth,
  };
}
