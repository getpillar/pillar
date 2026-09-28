import { Queue } from "bullmq";
import type { ConnectionOptions, QueueOptions, JobsOptions } from "bullmq";
import { createRedisConnection } from "./redis.js";

const connection = createRedisConnection();

/**
 * Standard job retention policy across all BullMQ queues (STG-2)
 */
export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  removeOnComplete: {
    count: 500,
    age: 24 * 3600,
  },
  removeOnFail: {
    count: 100,
    age: 7 * 24 * 3600,
  },
};

// TYPE-CAST-REASON: BullMQ ConnectionOptions type mismatch with ioredis
export const queueOptions: QueueOptions = {
  connection: connection as unknown as ConnectionOptions,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
};

// Notifications Queue: Real-time alerts, SSE triggers, and emails (Low latency)
export const notificationsQueue = new Queue("notifications", queueOptions);
