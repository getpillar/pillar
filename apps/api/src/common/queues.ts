import { Queue } from "bullmq";
import type { ConnectionOptions, QueueOptions, JobsOptions } from "bullmq";
import { createRedisConnection } from "@/common/redis.js";

const connection = createRedisConnection();

/**
 * Standard job retention policy across all BullMQ queues (STG-2):
 * - Keeps completed jobs capped to 500 (or 24h) to prevent unbounded Redis key accumulation.
 * - Caps failed jobs to at most 100 entries for up to 7 days, allowing sufficient debugging
 *   window while preventing failed job payloads from exhausting Redis RAM.
 */
export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  removeOnComplete: {
    count: 500,
    age: 24 * 3600, // 24 hours in seconds
  },
  removeOnFail: {
    count: 100,
    age: 7 * 24 * 3600, // 7 days in seconds
  },
};

// TYPE-CAST-REASON: BullMQ ConnectionOptions type mismatch with ioredis
export const queueOptions: QueueOptions = {
  connection: connection as unknown as ConnectionOptions,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
};

// Notifications: Real-time alerts, SSE triggers, and emails (Low latency)
export const notificationsQueue = new Queue("notifications", queueOptions);

// Reports: Heavy PDF generation and document compilation (CPU intensive)
export const reportsQueue = new Queue("reports", queueOptions);

// Bulk Imports: Large CSV parsing and batch DB insertion (High throughput)
export const bulkImportsQueue = new Queue("bulk-imports", queueOptions);

// Analytics: Math-heavy forecasting and data crunching (Background processing)
export const analyticsQueue = new Queue("analytics", queueOptions);

// System: Audit logs and core infrastructure events (Resilient persistence)
export const systemQueue = new Queue("system", queueOptions);

// PillarAI: Domain event processing for AI reasoning (consumed by apps/ai)
export const pillarAIQueue = new Queue("pillar-ai", queueOptions);
