import { Queue } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import {
  createServiceMetrics,
  dbConfig,
  DEFAULT_DB_POOL_SIZE,
  DEFAULT_PGBOUNCER_POOL_SIZE,
  getQueueOptions,
} from "@pillar/config";
import { createRedisConnection, redis } from "./redis.js";
import { llmCircuitBreaker } from "./circuit-breaker.js";

export const aiMetrics = createServiceMetrics("pillar-ai");

const configuredPoolLimit =
  dbConfig.poolSize ??
  (dbConfig.pgbouncerEnabled
    ? DEFAULT_PGBOUNCER_POOL_SIZE
    : DEFAULT_DB_POOL_SIZE);

aiMetrics.dbPoolConfiguredLimit.set(configuredPoolLimit, {
  service: "pillar-ai",
  pgbouncer: String(dbConfig.pgbouncerEnabled),
});

let pillarAIInspectQueue: Queue | null = null;
function getPillarAIQueueForMetrics(): Queue | null {
  if (pillarAIInspectQueue) return pillarAIInspectQueue;
  const status = (redis as { status?: string }).status;
  if (status !== "ready" && status !== "connect") {
    return null;
  }
  pillarAIInspectQueue = new Queue(
    "pillar-ai",
    getQueueOptions(createRedisConnection() as unknown as ConnectionOptions),
  );
  return pillarAIInspectQueue;
}

const QUEUE_STATES = [
  "waiting",
  "active",
  "failed",
  "delayed",
  "completed",
] as const;

function circuitStateToNumber(state: string): number {
  if (state === "OPEN") return 2;
  if (state === "HALF_OPEN") return 1;
  return 0;
}

aiMetrics.registry.addScrapeHook(async () => {
  const breakerStats = llmCircuitBreaker.getStats();
  aiMetrics.aiCircuitBreakerState.set(
    circuitStateToNumber(String(breakerStats.state)),
    { service: "pillar-ai" },
  );

  const queue = getPillarAIQueueForMetrics();
  if (!queue) return;

  try {
    const counts = await Promise.race([
      queue.getJobCounts(...QUEUE_STATES),
      new Promise<never>((_, reject) => {
        const t = setTimeout(() => reject(new Error("Metrics timeout")), 1000);
        t.unref();
      }),
    ]);
    for (const state of QUEUE_STATES) {
      const val = counts[state as keyof typeof counts] ?? 0;
      aiMetrics.bullmqQueueJobs.set(val, {
        service: "pillar-ai",
        queue: "pillar-ai",
        state,
      });
    }
  } catch {
    // Non-fatal if Redis queue count lookup fails during scrape
  }
});

export interface RecordLlmMetricsOptions {
  model: string;
  status: string;
  cached?: boolean;
  durationMs: number;
  inputTokens?: number;
  outputTokens?: number;
  estimatedCostUsd?: number;
}

export function recordLlmMetrics(opts: RecordLlmMetricsOptions): void {
  const model = opts.model || "unknown";
  aiMetrics.aiLlmRequestsTotal.inc({
    service: "pillar-ai",
    model,
    status: opts.status,
    cached: String(Boolean(opts.cached)),
  });
  aiMetrics.aiLlmDurationSeconds.observe(Math.max(0, opts.durationMs) / 1000, {
    service: "pillar-ai",
    model,
  });
  if (opts.inputTokens && opts.inputTokens > 0) {
    aiMetrics.aiLlmTokensTotal.inc(
      { service: "pillar-ai", model, type: "input" },
      opts.inputTokens,
    );
  }
  if (opts.outputTokens && opts.outputTokens > 0) {
    aiMetrics.aiLlmTokensTotal.inc(
      { service: "pillar-ai", model, type: "output" },
      opts.outputTokens,
    );
  }
  if (opts.estimatedCostUsd && opts.estimatedCostUsd > 0) {
    aiMetrics.aiLlmCostUsdTotal.inc(
      { service: "pillar-ai", model },
      opts.estimatedCostUsd,
    );
  }
}

export async function closeAIMetricsResources(): Promise<void> {
  if (pillarAIInspectQueue) {
    try {
      await pillarAIInspectQueue.close();
    } catch {
      // ignore close errors during shutdown
    }
    pillarAIInspectQueue = null;
  }
}
