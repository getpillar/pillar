import { Queue } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import { createRedisConnection } from "./redis.js";

const connection = createRedisConnection();

// TYPE-CAST-REASON: BullMQ ConnectionOptions type mismatch with ioredis
const queueOptions = {
  connection: connection as unknown as ConnectionOptions,
};

// Notifications Queue: Real-time alerts, SSE triggers, and emails (Low latency)
export const notificationsQueue = new Queue("notifications", queueOptions);
