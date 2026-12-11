import { Queue } from "bullmq";
import type {
  BulkJobOptions,
  ConnectionOptions,
  JobsOptions,
  QueueOptions,
} from "bullmq";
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

/**
 * BullMQ Queue subclass that propagates active W3C traceparent and request ID
 * metadata (`_trace`) into enqueued jobs without mutating mock/spy instances.
 */
export class TracedQueue extends Queue {
  override add(
    name: string,
    data: unknown,
    opts?: JobsOptions,
  ): ReturnType<Queue["add"]> {
    const tracedData =
      data && typeof data === "object" && !Array.isArray(data)
        ? injectBullmqTraceMetadata(data as Record<string, unknown>)
        : data;
    return super.add(name, tracedData, opts);
  }

  override addBulk(
    jobs: { name: string; data: unknown; opts?: BulkJobOptions }[],
  ): ReturnType<Queue["addBulk"]> {
    const tracedJobs = jobs.map((job) => ({
      ...job,
      data:
        job.data && typeof job.data === "object" && !Array.isArray(job.data)
          ? injectBullmqTraceMetadata(job.data as Record<string, unknown>)
          : job.data,
    }));
    return super.addBulk(tracedJobs);
  }
}

// Notifications: Real-time alerts, SSE triggers, and emails (Low latency)
export const notificationsQueue = new TracedQueue(
  "notifications",
  queueOptions,
);

// Reports: Heavy PDF generation and document compilation (CPU intensive)
export const reportsQueue = new TracedQueue("reports", queueOptions);

// Bulk Imports: Large CSV parsing and batch DB insertion (High throughput)
export const bulkImportsQueue = new TracedQueue("bulk-imports", queueOptions);

// Analytics: Math-heavy forecasting and data crunching (Background processing)
export const analyticsQueue = new TracedQueue("analytics", queueOptions);

// System: Audit logs and core infrastructure events (Resilient persistence)
export const systemQueue = new TracedQueue("system", queueOptions);

// PillarAI: Domain event processing for AI reasoning (consumed by apps/ai)
export const pillarAIQueue = new TracedQueue("pillar-ai", queueOptions);
