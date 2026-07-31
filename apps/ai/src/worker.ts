import { Worker, Job } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import { createRedisConnection } from "@/common/redis.js";
import { logger } from "@/common/logger.js";
import { tenantContext } from "@pillar/database";

import { analyzeDomainEventWorkflow } from "@/mastra/workflows/analyze-domain-event.workflow.js";

const connection = createRedisConnection();

logger.info("Starting PillarAI BullMQ Background Worker...");

const jobProcessor = async (job: Job) => {
  logger.info(
    `[PillarAI Worker] Processing job ${job.id} of type ${job.name} on queue ${job.queueName}`,
  );

  const tenantId = job.data?.tenantId;
  const userId = job.data?.userId;

  await tenantContext.run({ tenantId, userId }, async () => {
    switch (job.name) {
      case "run-ai-analysis":
        logger.info(
          `[PillarAI Worker] Running AI reasoning for event: ${job.data.eventId}`,
        );
        await analyzeDomainEventWorkflow.execute(job.data);
        break;
      default:
        logger.warn(`[PillarAI Worker] Unknown job type: ${job.name}`);
    }
  });

  return { success: true };
};

export const pillarAIWorker = new Worker("pillar-ai", jobProcessor, {
  connection: connection as unknown as ConnectionOptions,
});

pillarAIWorker.on("completed", (job) => {
  logger.info(`[PillarAI Worker] Job ${job.id} completed!`);
});

pillarAIWorker.on("failed", (job, err) => {
  logger.error(
    `[PillarAI Worker] Job ${job?.id} failed with error: ${err.message}`,
  );
});

const shutdown = async (signal: string) => {
  logger.info(
    `${signal} received, shutting down PillarAI worker gracefully...`,
  );
  await pillarAIWorker.close();
  connection.disconnect();
  process.exit(0);
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
