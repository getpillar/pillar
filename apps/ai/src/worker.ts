import { Worker, Job } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import { createRedisConnection } from "@/common/redis.js";
import { logger } from "@/common/logger.js";
import { tenantContext } from "@pillar/database";

import { analyzeDomainEventWorkflow } from "@/mastra/workflows/analyze-domain-event.workflow.js";

const connection = createRedisConnection();

logger.info("[PillarAI Worker] Starting BullMQ Background Worker...");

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
  await pillarAIWorker.close();
  connection.disconnect();
  process.exit(0);
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
