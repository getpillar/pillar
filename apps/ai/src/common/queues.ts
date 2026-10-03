import { Queue } from "bullmq";
import type { ConnectionOptions, QueueOptions } from "bullmq";
import { DEFAULT_JOB_OPTIONS, getQueueOptions } from "@pillar/config";
import { createRedisConnection } from "./redis.js";

export { DEFAULT_JOB_OPTIONS };

const connection = createRedisConnection();

// TYPE-CAST-REASON: BullMQ ConnectionOptions type mismatch with ioredis
export const queueOptions: QueueOptions = getQueueOptions(
  connection as unknown as ConnectionOptions,
) as QueueOptions;

// Notifications Queue: Real-time alerts, SSE triggers, and emails (Low latency)
export const notificationsQueue = new Queue("notifications", queueOptions);
