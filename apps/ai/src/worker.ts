import { Worker, Job } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import { createRedisConnection } from "./common/redis.js";
import { logger } from "./common/logger.js";
import { pillarAIConfig } from "@pillar/config";
import { prisma, tenantContext } from "@pillar/database";
import {
  acquireTenantConcurrency,
  releaseTenantConcurrency,
} from "./common/tenant-concurrency.js";
import { autoResolveExpiredCards } from "./domain/card-expiration.service.js";

import { analyzeDomainEventWorkflow } from "./mastra/workflows/analyze-domain-event.workflow.js";
import { extractDocumentContent } from "./domain/document-extractor.service.js";
import { ingestDocumentChunks } from "./domain/embedding.service.js";
import { shouldStartPillarAIWorker } from "./common/startup-guard.js";
export { shouldStartPillarAIWorker };

const isDirectExecution =
  import.meta.url === `file://${process.argv[1]}` ||
  Boolean(process.argv[1]?.endsWith("worker.js")) ||
  Boolean(process.argv[1]?.endsWith("worker.ts"));

if (isDirectExecution && !shouldStartPillarAIWorker()) {
  process.exit(0);
}

const connection = createRedisConnection();

const OUTBOX_RETENTION_DAYS = 7;
const OUTBOX_CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6-hour interval
const CARD_EXPIRATION_SWEEP_INTERVAL_MS = 60 * 60 * 1000; // 1-hour interval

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

logger.info(
  {
    workerConcurrency: pillarAIConfig.workerConcurrency,
    maxConcurrentPerTenant: pillarAIConfig.maxConcurrentPerTenant,
  },
  "[PillarAI Worker] Starting BullMQ Background Worker with concurrency control",
);

// Trigger initial cleanups on worker startup and schedule periodic sweeps
purgeExpiredOutboxRecords().catch(() => {});
autoResolveExpiredCards().catch(() => {});

const cleanupInterval = setInterval(
  purgeExpiredOutboxRecords,
  OUTBOX_CLEANUP_INTERVAL_MS,
);
cleanupInterval.unref();

const cardExpirationInterval = setInterval(
  autoResolveExpiredCards,
  CARD_EXPIRATION_SWEEP_INTERVAL_MS,
);
cardExpirationInterval.unref();

const jobProcessor = async (job: Job) => {
  const tenantId = job.data?.tenantId;
  const userId = job.data?.userId;

  logger.info(
    { jobId: job.id, jobName: job.name, queue: job.queueName, tenantId },
    "[PillarAI Worker] Processing job",
  );

  const acquired = await acquireTenantConcurrency(tenantId);
  if (!acquired) {
    throw new Error(
      `RateLimit: Tenant ${tenantId} reached max concurrent AI jobs (${pillarAIConfig.maxConcurrentPerTenant})`,
    );
  }

  try {
    await tenantContext.run({ tenantId, userId }, async () => {
      switch (job.name) {
        case "run-ai-analysis":
          logger.info(
            { eventId: job.data.eventId, tenantId, userId },
            "[PillarAI Worker] Running AI reasoning for domain event",
          );
          await analyzeDomainEventWorkflow.execute(job.data);
          break;
        case "embed-document": {
          const {
            documentId,
            documentName,
            documentType = "general",
            projectId,
            storagePath,
            mimeType,
            tags,
            versionNumber,
            changeNotes,
          } = job.data;

          logger.info(
            { documentId, documentName, documentType, tenantId, projectId },
            "[PillarAI Worker] Processing automated document embedding",
          );

          const content = await extractDocumentContent({
            documentName,
            documentType,
            projectId,
            storagePath,
            mimeType,
            tags,
            versionNumber,
            changeNotes,
          });

          const result = await ingestDocumentChunks({
            tenantId,
            projectId,
            documentId,
            documentName,
            documentType,
            content,
          });

          logger.info(
            {
              documentId,
              documentName,
              tenantId,
              chunksIngested: result.chunksIngested,
            },
            "[PillarAI Worker] Automated document embedding completed successfully",
          );
          break;
        }
        default:
          logger.warn(
            { jobName: job.name, jobId: job.id },
            "[PillarAI Worker] Unknown job type received",
          );
      }
    });
  } finally {
    await releaseTenantConcurrency(tenantId);
  }

  return { success: true };
};

export const pillarAIWorker = new Worker("pillar-ai", jobProcessor, {
  connection: connection as unknown as ConnectionOptions,
  concurrency: pillarAIConfig.workerConcurrency,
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
  clearInterval(cardExpirationInterval);
  await pillarAIWorker.close();
  connection.disconnect();
  try {
    await prisma.$disconnect?.();
  } catch (err) {
    logger.warn(
      { err },
      "[PillarAI Worker] Failed to disconnect Prisma client on shutdown",
    );
  }
  process.exit(0);
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
