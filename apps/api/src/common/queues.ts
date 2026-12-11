import { Queue } from "bullmq";
import type { ConnectionOptions, QueueOptions } from "bullmq";
import {
  DEFAULT_JOB_OPTIONS,
  getQueueOptions,
  injectBullmqTraceMetadata,
} from "@pillar/config";
import { createRedisConnection } from "@/common/redis.js";

export { DEFAULT_JOB_OPTIONS };

const connection = createRedisConnection();

// TYPE-CAST-REASON: BullMQ ConnectionOptions type mismatch with ioredis
export const queueOptions: QueueOptions = getQueueOptions(
  connection as unknown as ConnectionOptions,
) as QueueOptions;

function instrumentQueueWithTracing(queue: Queue): Queue {
  const originalAdd = queue.add.bind(queue);
  queue.add = ((name: string, data: unknown, opts?: unknown) => {
    const tracedData =
      data && typeof data === "object" && !Array.isArray(data)
        ? injectBullmqTraceMetadata(data as Record<string, unknown>)
        : data;
    return originalAdd(name, tracedData, opts as never);
  }) as typeof queue.add;
  return queue;
}

// Notifications: Real-time alerts, SSE triggers, and emails (Low latency)
export const notificationsQueue = instrumentQueueWithTracing(
  new Queue("notifications", queueOptions),
);

// Reports: Heavy PDF generation and document compilation (CPU intensive)
export const reportsQueue = instrumentQueueWithTracing(
  new Queue("reports", queueOptions),
);

// Bulk Imports: Large CSV parsing and batch DB insertion (High throughput)
export const bulkImportsQueue = instrumentQueueWithTracing(
  new Queue("bulk-imports", queueOptions),
);

// Analytics: Math-heavy forecasting and data crunching (Background processing)
export const analyticsQueue = instrumentQueueWithTracing(
  new Queue("analytics", queueOptions),
);

// System: Audit logs and core infrastructure events (Resilient persistence)
export const systemQueue = instrumentQueueWithTracing(
  new Queue("system", queueOptions),
);

// PillarAI: Domain event processing for AI reasoning (consumed by apps/ai)
export const pillarAIQueue = instrumentQueueWithTracing(
  new Queue("pillar-ai", queueOptions),
);
