import { Worker, Job } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import { createRedisConnection } from "@/common/redis.js";
import { logger } from "@/common/logger.js";
import { prisma, tenantContext } from "@pillar/database";

import { analyzeDomainEventWorkflow } from "@/mastra/workflows/analyze-domain-event.workflow.js";

const connection = createRedisConnection();

const OUTBOX_RETENTION_DAYS = 7;
const OUTBOX_CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6-hour interval

async function purgeExpiredOutboxRecords() {
  try {
    const cutoffDate = new Date(
      Date.now() - OUTBOX_RETENTION_DAYS * 24 * 60 * 60 * 1000,
    );
    const result = await prisma.domainEventOutbox.deleteMany({
      where: {
        status: { in: ["delivered", "failed"] },
        createdAt: { lt: cutoffDate },
      },
    });
    if (result.count > 0) {
      logger.info(
        { deletedCount: result.count, cutoffDate: cutoffDate.toISOString() },
        "[PillarAI Worker] Purged expired domain event outbox records",
      );
    }
  } catch (err) {
    logger.error(
      { err },
      "[PillarAI Worker] Failed to purge expired domain event outbox records",
    );
  }
}

logger.info("[PillarAI Worker] Starting BullMQ Background Worker");

// Trigger initial cleanup on worker startup and schedule periodic sweep
purgeExpiredOutboxRecords().catch(() => {});
const cleanupInterval = setInterval(
  purgeExpiredOutboxRecords,
  OUTBOX_CLEANUP_INTERVAL_MS,
);
cleanupInterval.unref();

const jobProcessor = async (job: Job) => {
  const tenantId = job.data?.tenantId;
  const userId = job.data?.userId;

  logger.info(
    { jobId: job.id, jobName: job.name, queue: job.queueName, tenantId },
    "[PillarAI Worker] Processing job",
  );

  await tenantContext.run({ tenantId, userId }, async () => {
    switch (job.name) {
      case "run-ai-analysis":
        logger.info(
          { eventId: job.data.eventId, tenantId, userId },
          "[PillarAI Worker] Running AI reasoning for domain event",
        );
        await analyzeDomainEventWorkflow.execute(job.data);
        break;
      default:
        logger.warn(
          { jobName: job.name, jobId: job.id },
          "[PillarAI Worker] Unknown job type received",
        );
    }
  });

  return { success: true };
};

export const pillarAIWorker = new Worker("pillar-ai", jobProcessor, {
  connection: connection as unknown as ConnectionOptions,
});

pillarAIWorker.on("completed", (job) => {
  logger.info(
    { jobId: job.id },
    "[PillarAI Worker] Job completed successfully",
  );
});

pillarAIWorker.on("failed", (job, err) => {
  logger.error(
    { jobId: job?.id, err, errorMsg: err.message },
    "[PillarAI Worker] Job failed with error",
  );
});

const shutdown = async (signal: string) => {
  logger.info(
    { signal },
    "[PillarAI Worker] Shutdown signal received, closing worker gracefully",
  );
  clearInterval(cleanupInterval);
  await pillarAIWorker.close();
  connection.disconnect();
  process.exit(0);
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
