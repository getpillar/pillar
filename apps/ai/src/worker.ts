import { Worker, Job } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import * as Sentry from "@sentry/node";
import { createRedisConnection } from "./common/redis.js";
import { logger } from "./common/logger.js";
import {
  configureOtlpTracer,
  createServiceMetrics,
  dbConfig,
  DEFAULT_DB_POOL_SIZE,
  DEFAULT_PGBOUNCER_POOL_SIZE,
  dlqConfig,
  extractBullmqTraceMetadata,
  monitoringConfig,
  pillarAIConfig,
  recordAndAlertDlqFailure,
  serverConfig,
  shutdownOtlpTracer,
  startWorkerHealthServer,
  traceAsync,
  workerConfig,
  type DlqJobLike,
  type DlqRedisLike,
  type WorkerHealthServerHandle,
  type WorkerReadinessResult,
} from "@pillar/config";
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

const isTestRuntime = serverConfig.isTest || process.env.VITEST === "true";

if (monitoringConfig.sentryDsn && !isTestRuntime) {
  Sentry.init({
    dsn: monitoringConfig.sentryDsn,
    environment: serverConfig.nodeEnv,
    tracesSampleRate:
      monitoringConfig.sentryTracesSampleRate ??
      (serverConfig.nodeEnv === "production" ? 0.1 : 1.0),
  });
}

configureOtlpTracer({
  serviceName: monitoringConfig.otelServiceName || "pillar-ai-worker",
});

export const aiWorkerMetrics = createServiceMetrics("pillar-ai-worker");
aiWorkerMetrics.dbPoolConfiguredLimit.set(
  dbConfig.poolSize ??
    (dbConfig.pgbouncerEnabled
      ? DEFAULT_PGBOUNCER_POOL_SIZE
      : DEFAULT_DB_POOL_SIZE),
  {
    service: "pillar-ai-worker",
    pgbouncer: String(dbConfig.pgbouncerEnabled),
  },
);

if (isDirectExecution && !shouldStartPillarAIWorker()) {
  process.exit(0);
}

const connection = createRedisConnection();
export const AI_WORKER_HEARTBEAT_KEY = "ai:worker:heartbeat";
export const AI_WORKER_HEARTBEAT_INTERVAL_MS = workerConfig.heartbeatIntervalMs;
export const AI_WORKER_HEARTBEAT_TTL_SECONDS = workerConfig.heartbeatTtlSeconds;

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
let cleanupInterval: NodeJS.Timeout | undefined;
let cardExpirationInterval: NodeJS.Timeout | undefined;
if (!isTestRuntime) {
  purgeExpiredOutboxRecords().catch(() => {});
  autoResolveExpiredCards().catch(() => {});

  cleanupInterval = setInterval(
    purgeExpiredOutboxRecords,
    OUTBOX_CLEANUP_INTERVAL_MS,
  );
  cleanupInterval.unref();

  cardExpirationInterval = setInterval(
    autoResolveExpiredCards,
    CARD_EXPIRATION_SWEEP_INTERVAL_MS,
  );
  cardExpirationInterval.unref();
}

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

  const traceMeta = extractBullmqTraceMetadata(job.data);
  const startHr = process.hrtime.bigint();
  const queueLabel = job.queueName || "pillar-ai";

  try {
    await traceAsync(
      {
        name: `bullmq.job.${job.name}`,
        kind: "CONSUMER",
        traceparent: traceMeta?.traceparent,
        reqId: traceMeta?.reqId,
        serviceName: "pillar-ai-worker",
        attributes: {
          "messaging.system": "bullmq",
          "messaging.destination.name": queueLabel,
          "messaging.operation": "process",
          "bullmq.job.id": job.id ?? "unknown",
          "bullmq.job.name": job.name,
          ...(tenantId ? { "pillar.tenant_id": tenantId } : {}),
        },
      },
      async () =>
        tenantContext.run({ tenantId, userId }, async () => {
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
        }),
    );
    const durationSec = Number(process.hrtime.bigint() - startHr) / 1e9;
    aiWorkerMetrics.bullmqJobsProcessedTotal.inc({
      service: "pillar-ai-worker",
      queue: queueLabel,
      job_name: job.name,
      status: "success",
    });
    aiWorkerMetrics.bullmqJobDurationSeconds.observe(durationSec, {
      service: "pillar-ai-worker",
      queue: queueLabel,
      job_name: job.name,
    });
  } catch (err) {
    const durationSec = Number(process.hrtime.bigint() - startHr) / 1e9;
    aiWorkerMetrics.bullmqJobsProcessedTotal.inc({
      service: "pillar-ai-worker",
      queue: queueLabel,
      job_name: job.name,
      status: "failed",
    });
    aiWorkerMetrics.bullmqJobDurationSeconds.observe(durationSec, {
      service: "pillar-ai-worker",
      queue: queueLabel,
      job_name: job.name,
    });
    throw err;
  } finally {
    await releaseTenantConcurrency(tenantId);
  }

  return { success: true };
};

export const handleAIWorkerJobFailure = async (
  job: DlqJobLike | undefined | null,
  err: Error,
  redisClient: DlqRedisLike = connection as unknown as DlqRedisLike,
) => {
  return recordAndAlertDlqFailure({
    queueName: "pillar-ai",
    job,
    error: err,
    redis: redisClient,
    logger,
    webhookUrl: dlqConfig.alertWebhookUrl,
    maxAlerts: dlqConfig.maxAlerts,
    onCaptureException: monitoringConfig.sentryDsn
      ? (captureErr, alert) => {
          Sentry.captureException(captureErr, {
            tags: {
              component: "pillar-ai-dlq",
              queue: alert.queueName,
              jobName: alert.jobName,
              ...(alert.tenantId ? { tenantId: alert.tenantId } : {}),
            },
            extra: {
              jobId: alert.jobId,
              attemptsMade: alert.attemptsMade,
              maxAttempts: alert.maxAttempts,
            },
          });
        }
      : undefined,
  });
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
  void handleAIWorkerJobFailure(job as unknown as DlqJobLike | undefined, err);
});

let lastAIHeartbeatAt: string | null = null;
let aiWorkerHealthServer: WorkerHealthServerHandle | null = null;

export const sendAIWorkerHeartbeat = async (
  conn = connection,
  ttlSeconds = AI_WORKER_HEARTBEAT_TTL_SECONDS,
) => {
  try {
    const nowIso = new Date().toISOString();
    const payload = JSON.stringify({
      timestamp: nowIso,
      pid: process.pid,
      uptime: process.uptime(),
      queues: ["pillar-ai"],
      status: "active",
    });
    await conn.set(AI_WORKER_HEARTBEAT_KEY, payload, "EX", ttlSeconds);
    lastAIHeartbeatAt = nowIso;
  } catch (err) {
    logger.warn(
      { err },
      "[PillarAI Worker] Failed to publish heartbeat to Redis",
    );
  }
};

export interface AIWorkerReadinessDeps {
  pingRedis?: () => Promise<string>;
  getRedisStatus?: () => string | undefined;
  checkDatabase?: () => Promise<unknown>;
  isWorkerRunning?: () => boolean;
}

export const checkAIWorkerReadiness = async (
  deps: AIWorkerReadinessDeps = {},
): Promise<WorkerReadinessResult> => {
  const redisStatus =
    deps.getRedisStatus?.() ?? (connection as { status?: string }).status;
  if (
    typeof redisStatus === "string" &&
    (redisStatus === "reconnecting" ||
      redisStatus === "close" ||
      redisStatus === "end")
  ) {
    return {
      ready: false,
      status: "unhealthy",
      message: `AI Worker Redis connection is ${redisStatus}`,
      details: { redis: "error", redisStatus, queues: ["pillar-ai"] },
    };
  }

  let redisOk = false;
  let redisError: string | undefined;
  try {
    const pong = deps.pingRedis
      ? await deps.pingRedis()
      : await connection.ping();
    redisOk = pong === "PONG";
    if (!redisOk) {
      redisError = `Unexpected Redis ping response: ${pong}`;
    }
  } catch (err: unknown) {
    redisError = err instanceof Error ? err.message : String(err);
  }

  let dbOk = false;
  let dbError: string | undefined;
  try {
    if (deps.checkDatabase) {
      await deps.checkDatabase();
    } else {
      await prisma.$queryRaw`SELECT 1`;
    }
    dbOk = true;
  } catch (err: unknown) {
    dbError = err instanceof Error ? err.message : String(err);
  }

  const workerOk = deps.isWorkerRunning
    ? deps.isWorkerRunning()
    : (() => {
        const typed = pillarAIWorker as unknown as {
          closing?: Promise<void> | boolean;
          isRunning?: () => boolean;
        };
        if (typed.closing) return false;
        if (typeof typed.isRunning === "function") return typed.isRunning();
        return true;
      })();

  const ready = redisOk && dbOk && workerOk;
  return {
    ready,
    status: ready ? "ok" : "unhealthy",
    ...(!ready
      ? {
          message:
            redisError ||
            dbError ||
            (!workerOk ? "PillarAI BullMQ worker is not running" : undefined),
        }
      : {}),
    details: {
      redis: redisOk ? "ok" : "error",
      db: dbOk ? "ok" : "error",
      workerRunning: workerOk,
      queues: ["pillar-ai"],
      lastHeartbeatAt: lastAIHeartbeatAt,
    },
  };
};

export const startAIWorkerHealthServer = async (
  port: number = workerConfig.aiHealthPort,
  deps?: AIWorkerReadinessDeps,
): Promise<WorkerHealthServerHandle> => {
  return startWorkerHealthServer({
    service: "pillar-ai-worker",
    port,
    checkReadiness: () => checkAIWorkerReadiness(deps),
    renderMetrics: () => aiWorkerMetrics.render(),
    metricsAuthToken: monitoringConfig.metricsAuthToken,
    logger,
  });
};

let heartbeatInterval: NodeJS.Timeout | undefined;
if (!isTestRuntime && (!isDirectExecution || shouldStartPillarAIWorker())) {
  void sendAIWorkerHeartbeat();
  heartbeatInterval = setInterval(() => {
    void sendAIWorkerHeartbeat();
  }, AI_WORKER_HEARTBEAT_INTERVAL_MS);
  heartbeatInterval.unref();

  startAIWorkerHealthServer()
    .then((handle) => {
      aiWorkerHealthServer = handle;
    })
    .catch((err) => {
      logger.error(
        { err },
        "[PillarAI Worker] Failed to start worker HTTP health probe server",
      );
    });
}

const shutdown = async (signal: string) => {
  logger.info(
    { signal },
    "[PillarAI Worker] Shutdown signal received, closing worker gracefully",
  );
  if (heartbeatInterval) {
    clearInterval(heartbeatInterval);
  }
  if (cleanupInterval) {
    clearInterval(cleanupInterval);
  }
  if (cardExpirationInterval) {
    clearInterval(cardExpirationInterval);
  }
  if (aiWorkerHealthServer) {
    try {
      await aiWorkerHealthServer.close();
    } catch (err) {
      logger.warn(
        { err },
        "[PillarAI Worker] Failed to close health server on shutdown",
      );
    }
  }
  try {
    await connection.del(AI_WORKER_HEARTBEAT_KEY);
  } catch (err) {
    logger.warn(
      { err },
      "[PillarAI Worker] Failed to remove heartbeat on shutdown",
    );
  }
  await pillarAIWorker.close();
  await shutdownOtlpTracer();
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

if (!isTestRuntime) {
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}
