import {
  createServiceMetrics,
  dbConfig,
  DEFAULT_DB_POOL_SIZE,
  DEFAULT_PGBOUNCER_POOL_SIZE,
} from "@pillar/config";
import {
  notificationsQueue,
  reportsQueue,
  bulkImportsQueue,
  analyticsQueue,
  systemQueue,
  pillarAIQueue,
} from "@/common/queues.js";
import { redis } from "@/common/redis.js";

export const apiMetrics = createServiceMetrics("pillar-api");

const configuredPoolLimit =
  dbConfig.poolSize ??
  (dbConfig.pgbouncerEnabled
    ? DEFAULT_PGBOUNCER_POOL_SIZE
    : DEFAULT_DB_POOL_SIZE);

apiMetrics.dbPoolConfiguredLimit.set(configuredPoolLimit, {
  service: "pillar-api",
  pgbouncer: String(dbConfig.pgbouncerEnabled),
});

const MONITORED_QUEUES = [
  { name: "notifications", queue: notificationsQueue },
  { name: "reports", queue: reportsQueue },
  { name: "bulk-imports", queue: bulkImportsQueue },
  { name: "analytics", queue: analyticsQueue },
  { name: "system", queue: systemQueue },
  { name: "pillar-ai", queue: pillarAIQueue },
] as const;

const QUEUE_STATES = [
  "waiting",
  "active",
  "failed",
  "delayed",
  "completed",
] as const;

async function withMetricsTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 1000,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Metrics timeout")),
          timeoutMs,
        );
        timer.unref();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

apiMetrics.registry.addScrapeHook(async () => {
  const redisStatus = (redis as { status?: string }).status;
  if (redisStatus !== "ready" && redisStatus !== "connect") {
    return;
  }

  await Promise.all(
    MONITORED_QUEUES.map(async ({ name, queue }) => {
      try {
        const counts = await withMetricsTimeout(
          queue.getJobCounts(...QUEUE_STATES),
        );
        for (const state of QUEUE_STATES) {
          const val = counts[state as keyof typeof counts] ?? 0;
          apiMetrics.bullmqQueueJobs.set(val, {
            service: "pillar-api",
            queue: name,
            state,
          });
        }
      } catch {
        // Non-fatal if queue Redis lookup fails during scrape
      }
    }),
  );
});
