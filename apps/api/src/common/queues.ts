import { Queue } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import { createRedisConnection } from "@/common/redis.js";

const connection = createRedisConnection();

// TYPE-CAST-REASON: BullMQ ConnectionOptions type mismatch with ioredis
const queueOptions = {
  connection: connection as unknown as ConnectionOptions,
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
