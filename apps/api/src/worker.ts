import { Worker, Job } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import * as Sentry from "@sentry/node";
import {
  configureOtlpTracer,
  createServiceMetrics,
  dbConfig,
  DEFAULT_DB_POOL_SIZE,
  DEFAULT_PGBOUNCER_POOL_SIZE,
  dlqConfig,
  extractBullmqTraceMetadata,
  monitoringConfig,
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
import { createRedisConnection } from "@/common/redis.js";
import {
  processNotificationsWork,
  notifyUsers,
} from "@/common/integrations/notifications.js";
import { emailService } from "@/common/services/email.service.js";
import { pdfService } from "@/common/services/pdf.service.js";
import {
  generateLienWaiverPdf,
  generateOwnerWeeklyReportPdf,
} from "@/common/integrations/pdf-generator.js";
import { generateProjectForecast } from "@/modules/analytics/services/forecaster.service.js";
import { generateRiskRadar } from "@/modules/analytics/services/risk-radar.service.js";
import { generateCashFlowForecast } from "@/modules/finance/services/cashflow.service.js";
import { bulkCreateBudgetItems } from "@/modules/budget/services/budget.service.js";
import { runComplianceScan } from "@/modules/compliance/domain/compliance-scanner.rules.js";
import { pLimitMap } from "@/common/utils/async.util.js";
import {
  prisma,
  tenantContext,
  runInTransaction,
  appendTamperEvidentAuditLog,
} from "@pillar/database";
import { logger } from "@/common/logger.js";
import { registerRecurringJobs, SCHEDULED_JOBS } from "@/common/schedulers.js";

export const DEFAULT_COMPLIANCE_SCAN_CONCURRENCY = 4;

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
  serviceName: monitoringConfig.otelServiceName || "pillar-api-worker",
});

export const apiWorkerMetrics = createServiceMetrics("pillar-api-worker");
apiWorkerMetrics.dbPoolConfiguredLimit.set(
  dbConfig.poolSize ??
    (dbConfig.pgbouncerEnabled
      ? DEFAULT_PGBOUNCER_POOL_SIZE
      : DEFAULT_DB_POOL_SIZE),
  {
    service: "pillar-api-worker",
    pgbouncer: String(dbConfig.pgbouncerEnabled),
  },
);

const connection = createRedisConnection();

logger.info("Starting BullMQ Background Worker...");

export const GLOBAL_JOB_TYPES = new Set([
  "run-compliance-scan",
  "password-reset-email",
  SCHEDULED_JOBS.CLEANUP_EXPIRED_TOKENS,
  SCHEDULED_JOBS.PRECOMPUTE_ANALYTICS,
  SCHEDULED_JOBS.ARCHIVE_AUDIT_LOGS,
]);

// Initialize recurring background schedules (daily maintenance, cleanup)
void registerRecurringJobs();

export const jobProcessor = async (job: Job) => {
  logger.info(
    `[Worker] Processing job ${job.id} of type ${job.name} on queue ${job.queueName}`,
  );

  const tenantId = job.data?.tenantId;
  const userId = job.data?.userId;

  const isGlobalAllowed = GLOBAL_JOB_TYPES.has(job.name) && !tenantId;

  if (!isGlobalAllowed) {
    if (!tenantId || typeof tenantId !== "string" || tenantId.trim() === "") {
      const errorMsg = `[Worker] Job ${job.id || "unknown"} of type "${job.name}" rejected: missing or invalid tenantId`;
      logger.error(errorMsg);
      throw new Error(errorMsg);
    }
  }

  const traceMeta = extractBullmqTraceMetadata(job.data);
  const startHr = process.hrtime.bigint();
  const queueLabel = job.queueName || "unknown";

  try {
    await traceAsync(
      {
        name: `bullmq.job.${job.name}`,
        kind: "CONSUMER",
        traceparent: traceMeta?.traceparent,
        reqId: traceMeta?.reqId,
        serviceName: "pillar-api-worker",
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
        tenantContext.run(
          { tenantId, userId, captureOldData: true },
          async () => {
            switch (job.name) {
              case "process-notifications":
                logger.info(
                  `[Worker] Processing notifications for type: ${job.data.type}`,
                );
                await processNotificationsWork(prisma, job.data);
                logger.info(`[Worker] Notifications dispatched!`);
                break;
              case "send-email": {
                logger.info(
                  `[Worker] Sending email notification to: ${job.data.to} (Subject: "${job.data.title}")`,
                );
                const emailResult = await emailService.sendNotificationEmail({
                  to: job.data.to,
                  recipientName: job.data.recipientName,
                  title: job.data.title,
                  message: job.data.message,
                  link: job.data.link,
                  priority: job.data.priority,
                  tenantId: job.data.tenantId,
                  notificationId: job.data.notificationId,
                });

                if (!emailResult.success) {
                  throw new Error(
                    emailResult.error ||
                      `Notification email delivery failed for ${job.data.to}`,
                  );
                }

                if (job.data.notificationId && job.data.tenantId) {
                  await prisma.notification.updateMany({
                    where: {
                      id: job.data.notificationId,
                      tenantId: job.data.tenantId,
                    },
                    data: {
                      emailSent: true,
                      emailSentAt: new Date(),
                    },
                  });
                }
                logger.info(
                  `[Worker] Email notification processed for ${job.data.to}: success=${emailResult.success}`,
                );
                break;
              }
              case "invitation-email": {
                logger.info(
                  `[Worker] Sending invitation email to: ${job.data.to} (Tenant: "${job.data.tenantName}")`,
                );
                const emailResult = await emailService.sendInvitationEmail({
                  to: job.data.to,
                  recipientName: job.data.recipientName,
                  inviterName: job.data.inviterName,
                  tenantName: job.data.tenantName,
                  role: job.data.role,
                  inviteUrl: job.data.inviteUrl,
                  expiresAt: job.data.expiresAt,
                });
                if (!emailResult.success) {
                  throw new Error(
                    emailResult.error ||
                      `Invitation email delivery failed for ${job.data.to}`,
                  );
                }
                logger.info(
                  `[Worker] Invitation email processed for ${job.data.to}: success=${emailResult.success}`,
                );
                break;
              }
              case "password-reset-email": {
                logger.info(
                  `[Worker] Sending password reset email to: ${job.data.to}`,
                );
                const emailResult = await emailService.sendPasswordResetEmail({
                  to: job.data.to,
                  recipientName: job.data.recipientName,
                  resetToken: job.data.resetToken,
                });
                if (!emailResult.success) {
                  throw new Error(
                    emailResult.error ||
                      `Password reset email delivery failed for ${job.data.to}`,
                  );
                }
                logger.info(
                  `[Worker] Password reset email processed for ${job.data.to}: success=${emailResult.success}`,
                );
                break;
              }
              case "generate-pdf": {
                logger.info(
                  `[Worker] Processing generate-pdf job for documentType: ${job.data.documentType}`,
                );
                const pdfResult = await pdfService.processPdfJob(job.data);
                logger.info(
                  `[Worker] PDF generated successfully: ${pdfResult.documentUrl}`,
                );
                break;
              }
              case "generate-lien-waiver": {
                logger.info(
                  `[Worker] Generating Lien Waiver PDF for project: ${job.data.projectId}`,
                );
                const waiverStorageKey = await generateLienWaiverPdf({
                  tenantId: job.data.tenantId,
                  projectId: job.data.projectId,
                  waiverId: job.data.waiverId,
                  type: job.data.type,
                  amount: Number(job.data.amount),
                });
                await prisma.lienWaiver.updateMany({
                  where: { id: job.data.waiverId, tenantId: job.data.tenantId },
                  data: {
                    documentUrl: waiverStorageKey,
                    status: "PENDING_SIGNATURE",
                  },
                });
                logger.info(
                  `[Worker] Lien Waiver generated at storageKey=${waiverStorageKey}`,
                );
                break;
              }
              case "generate-owner-report": {
                logger.info(
                  `[Worker] Generating Owner Report PDF for project: ${job.data.projectId}`,
                );
                const reportStorageKey = await generateOwnerWeeklyReportPdf({
                  tenantId: job.data.tenantId,
                  projectId: job.data.projectId,
                  reportId: job.data.reportId,
                  startDate: new Date(job.data.startDate),
                  endDate: new Date(job.data.endDate),
                });
                await prisma.ownerWeeklyReport.updateMany({
                  where: { id: job.data.reportId, tenantId: job.data.tenantId },
                  data: { documentUrl: reportStorageKey, status: "COMPLETED" },
                });
                logger.info(
                  `[Worker] Owner Report generated at storageKey=${reportStorageKey}`,
                );
                break;
              }
              case "generate-project-forecast":
                logger.info(
                  `[Worker] Generating project forecast for project: ${job.data.projectId}`,
                );
                await generateProjectForecast(
                  job.data.projectId,
                  job.data.tenantId,
                );
                logger.info(
                  `[Worker] Project forecast generated for ${job.data.projectId}`,
                );
                break;
              case "generate-cashflow-forecast":
                logger.info(
                  `[Worker] Generating cash flow forecast for project: ${job.data.projectId}`,
                );
                await generateCashFlowForecast(
                  job.data.projectId,
                  job.data.tenantId,
                );
                logger.info(
                  `[Worker] Cash flow forecast generated for ${job.data.projectId}`,
                );
                break;
              case "generate-risk-radar":
                logger.info(
                  `[Worker] Generating risk radar for project: ${job.data.projectId}`,
                );
                await generateRiskRadar(job.data.projectId, job.data.tenantId);
                logger.info(
                  `[Worker] Risk radar generated for ${job.data.projectId}`,
                );
                break;
              case "bulk-import-budget": {
                logger.info(
                  `[Worker] Processing bulk import of ${job.data.items?.length || 0} items for project: ${job.data.projectId}`,
                );

                // Simulating validation dry-run
                await job.updateProgress(10);
                const { redis } = await import("@/common/redis.js");

                await bulkCreateBudgetItems(
                  job.data.tenantId,
                  job.data.projectId,
                  job.data.items,
                );

                await job.updateProgress(100);

                const payload = JSON.stringify({
                  type: "BULK_IMPORT_COMPLETED",
                  projectId: job.data.projectId,
                  count: job.data.items?.length || 0,
                });

                // Notify frontend: publish to user channel, tenant channel, and legacy channel
                const publishPromises: Promise<number>[] = [];

                if (job.data.userId) {
                  publishPromises.push(
                    redis.publish(
                      `user:notifications:${job.data.userId}`,
                      payload,
                    ),
                  );
                }

                if (job.data.tenantId) {
                  publishPromises.push(
                    redis.publish(
                      `user:notifications:${job.data.tenantId}`,
                      payload,
                    ),
                  );
                  publishPromises.push(
                    redis.publish(
                      `tenant:notifications:${job.data.tenantId}`,
                      payload,
                    ),
                  );
                }

                await Promise.allSettled(publishPromises);

                // Record in-app notification if job was initiated by an authenticated user
                if (job.data.userId && job.data.tenantId) {
                  try {
                    await notifyUsers(prisma, {
                      tenantId: job.data.tenantId,
                      userIds: [job.data.userId],
                      type: "BULK_IMPORT_COMPLETED",
                      title: "Budget Import Complete",
                      message: `Successfully imported ${job.data.items?.length || 0} budget item(s) for project.`,
                      link: `/projects/${job.data.projectId}/budget`,
                      priority: "normal",
                      preferenceKey: "notifyBudgetAlerts",
                    });
                  } catch (notifErr) {
                    logger.warn(
                      { err: notifErr },
                      "Failed to queue in-app notification for bulk budget import",
                    );
                  }
                }

                logger.info(
                  `[Worker] Bulk import completed for ${job.data.projectId}`,
                );
                break;
              }
              case "run-compliance-scan": {
                logger.info(
                  `[Worker] Running compliance scan for tenant: ${tenantId || "all"}`,
                );
                if (tenantId) {
                  const stats = await tenantContext.run(
                    { tenantId },
                    async () => {
                      return runComplianceScan(prisma, tenantId);
                    },
                  );
                  logger.info(
                    `[Worker] Compliance scan completed for ${tenantId}: created ${stats.alertsCreated}, updated ${stats.alertsUpdated}`,
                  );
                } else {
                  const startTime = Date.now();
                  const tenants = await prisma.tenant.findMany({
                    select: { id: true },
                  });

                  const concurrency = Math.max(
                    1,
                    parseInt(
                      process.env.COMPLIANCE_SCAN_CONCURRENCY || "",
                      10,
                    ) || DEFAULT_COMPLIANCE_SCAN_CONCURRENCY,
                  );

                  let totalAlertsCreated = 0;
                  let totalAlertsUpdated = 0;
                  let totalScanned = 0;
                  let totalHighSeverity = 0;
                  let succeededCount = 0;
                  let failedCount = 0;

                  await pLimitMap(tenants, concurrency, async (tenant) => {
                    await tenantContext.run(
                      { tenantId: tenant.id },
                      async () => {
                        try {
                          const stats = await runComplianceScan(
                            prisma,
                            tenant.id,
                          );
                          totalAlertsCreated += stats.alertsCreated;
                          totalAlertsUpdated += stats.alertsUpdated;
                          totalScanned += stats.totalScanned;
                          totalHighSeverity += stats.highSeverityCount;
                          succeededCount++;
                        } catch (err) {
                          failedCount++;
                          logger.error(
                            { err, tenantId: tenant.id },
                            `[Worker] Compliance scan failed for tenant ${tenant.id}`,
                          );
                        }
                      },
                    );
                  });

                  const durationMs = Date.now() - startTime;
                  logger.info(
                    {
                      totalTenants: tenants.length,
                      succeeded: succeededCount,
                      failed: failedCount,
                      alertsCreated: totalAlertsCreated,
                      alertsUpdated: totalAlertsUpdated,
                      totalScanned,
                      highSeverity: totalHighSeverity,
                      concurrency,
                      durationMs,
                    },
                    `[Worker] Global compliance scan completed across ${tenants.length} tenants (${succeededCount} succeeded, ${failedCount} failed) in ${durationMs}ms`,
                  );
                }
                break;
              }
              case "write-audit-log": {
                logger.info(
                  `[Worker] Writing audit log for model: ${job.data.model}`,
                );
                await runInTransaction(async (tx) => {
                  await appendTamperEvidentAuditLog(tx, {
                    tenantId: job.data.tenantId,
                    userId: job.data.userId ?? null,
                    action: job.data.action,
                    model: job.data.model,
                    recordId: job.data.recordId,
                    oldData: job.data.oldData,
                    newData: job.data.newData,
                  });
                });
                break;
              }
              case SCHEDULED_JOBS.CLEANUP_EXPIRED_TOKENS: {
                logger.info(
                  "[Worker] Running expired & revoked refresh token cleanup",
                );
                const { cleanupExpiredRefreshTokens } =
                  await import("@/modules/auth/services/auth.service.js");
                const { count } = await cleanupExpiredRefreshTokens(prisma);
                logger.info(
                  `[Worker] Expired token cleanup complete. Pruned ${count} tokens.`,
                );
                break;
              }
              case SCHEDULED_JOBS.ARCHIVE_AUDIT_LOGS: {
                logger.info(
                  "[Worker] Running scheduled audit log archival and pruning (STG-1)",
                );
                const { AuditArchivalService } =
                  await import("@/modules/audit/services/audit-archival.service.js");
                const summary =
                  await AuditArchivalService.archiveAllTenantsAuditLogs(prisma);
                logger.info(
                  {
                    processedTenants: summary.processedTenants,
                    totalTenants: summary.totalTenants,
                    failedTenants: summary.failedTenants,
                    totalArchived: summary.totalArchived,
                    totalPruned: summary.totalPruned,
                    totalBytesCompressed: summary.totalBytesCompressed,
                    durationMs: summary.durationMs,
                  },
                  `[Worker] Audit log archival complete. Tenants: ${summary.processedTenants}/${summary.totalTenants}, Archived: ${summary.totalArchived}, Pruned: ${summary.totalPruned}, Compressed Bytes: ${summary.totalBytesCompressed} in ${summary.durationMs}ms`,
                );
                break;
              }
              case SCHEDULED_JOBS.PRECOMPUTE_ANALYTICS: {
                logger.info(
                  "[Worker] Running scheduled analytics pre-computation",
                );
                const tenants = await prisma.tenant.findMany({
                  select: { id: true },
                });
                const { getAnalyticsSummary } =
                  await import("@/modules/analytics/services/analytics.service.js");
                for (const tenant of tenants) {
                  try {
                    await tenantContext.run(
                      { tenantId: tenant.id },
                      async () => {
                        await getAnalyticsSummary(tenant.id);
                      },
                    );
                  } catch (err) {
                    logger.warn(
                      { err, tenantId: tenant.id },
                      "[Worker] Failed to precompute analytics for tenant",
                    );
                  }
                }
                logger.info(
                  `[Worker] Precomputed analytics summary for ${tenants.length} tenants`,
                );
                break;
              }
              case "reconcile-erp-webhook": {
                logger.info(
                  `[Worker] Processing ERP webhook reconciliation: tenant=${job.data.tenantId}, provider=${job.data.provider}, entityType=${job.data.entityType}, externalId=${job.data.externalId || "batch"}`,
                );
                const { reconcileErpWebhook } =
                  await import("@/modules/erp/services/erp-reconciliation.service.js");
                const result = await reconcileErpWebhook(job.data, logger);
                logger.info(
                  { result, jobData: job.data },
                  `[Worker] ERP webhook reconciliation completed for ${job.data.entityType} (${job.data.externalId || "batch"}) with status=${result.status}`,
                );
                break;
              }
              default:
                logger.warn(`[Worker] Unknown job type: ${job.name}`);
            }
          },
        ),
    );
    const durationSec = Number(process.hrtime.bigint() - startHr) / 1e9;
    apiWorkerMetrics.bullmqJobsProcessedTotal.inc({
      service: "pillar-api-worker",
      queue: queueLabel,
      job_name: job.name,
      status: "success",
    });
    apiWorkerMetrics.bullmqJobDurationSeconds.observe(durationSec, {
      service: "pillar-api-worker",
      queue: queueLabel,
      job_name: job.name,
    });
    return { success: true };
  } catch (err) {
    const durationSec = Number(process.hrtime.bigint() - startHr) / 1e9;
    apiWorkerMetrics.bullmqJobsProcessedTotal.inc({
      service: "pillar-api-worker",
      queue: queueLabel,
      job_name: job.name,
      status: "failed",
    });
    apiWorkerMetrics.bullmqJobDurationSeconds.observe(durationSec, {
      service: "pillar-api-worker",
      queue: queueLabel,
      job_name: job.name,
    });
    throw err;
  }
};

const queueNames = [
  "notifications",
  "reports",
  "bulk-imports",
  "analytics",
  "system",
];

export const handleApiWorkerJobFailure = async (
  queueName: string,
  job: DlqJobLike | undefined | null,
  err: Error,
  redisClient: DlqRedisLike = connection as unknown as DlqRedisLike,
) => {
  return recordAndAlertDlqFailure({
    queueName,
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
              component: "bullmq-dlq",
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

const workers = queueNames.map((queueName) => {
  const worker = new Worker(queueName, jobProcessor, {
    connection: connection as unknown as ConnectionOptions,
  });

  worker.on("completed", (job) => {
    logger.info(`[Worker:${queueName}] Job ${job.id} completed!`);
  });

  worker.on("failed", (job, err) => {
    void handleApiWorkerJobFailure(
      queueName,
      job as unknown as DlqJobLike | undefined,
      err,
    );
  });

  return worker;
});

// Publish worker heartbeat to Redis for health check tracking
export const HEARTBEAT_INTERVAL_MS = workerConfig.heartbeatIntervalMs;
export const HEARTBEAT_TTL_SECONDS = workerConfig.heartbeatTtlSeconds;

let lastHeartbeatAt: string | null = null;
let workerHealthServer: WorkerHealthServerHandle | null = null;

export const sendHeartbeat = async (
  conn = connection,
  queues = queueNames,
  ttlSeconds = HEARTBEAT_TTL_SECONDS,
) => {
  try {
    const nowIso = new Date().toISOString();
    const payload = JSON.stringify({
      timestamp: nowIso,
      pid: process.pid,
      uptime: process.uptime(),
      queues,
      status: "active",
    });
    await conn.set("worker:heartbeat", payload, "EX", ttlSeconds);
    lastHeartbeatAt = nowIso;
  } catch (err) {
    logger.warn({ err }, "[Worker] Failed to publish heartbeat to Redis");
  }
};

export interface ApiWorkerReadinessDeps {
  pingRedis?: () => Promise<string>;
  getRedisStatus?: () => string | undefined;
  checkDatabase?: () => Promise<unknown>;
  areWorkersRunning?: () => boolean;
}

export const checkApiWorkerReadiness = async (
  deps: ApiWorkerReadinessDeps = {},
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
      message: `Worker Redis connection is ${redisStatus}`,
      details: { redis: "error", redisStatus, queues: queueNames },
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

  const workersOk = deps.areWorkersRunning
    ? deps.areWorkersRunning()
    : workers.every((w) => {
        const typed = w as unknown as {
          closing?: Promise<void> | boolean;
          isRunning?: () => boolean;
        };
        if (typed.closing) return false;
        if (typeof typed.isRunning === "function") return typed.isRunning();
        return true;
      });

  const ready = redisOk && dbOk && workersOk;
  return {
    ready,
    status: ready ? "ok" : "unhealthy",
    ...(!ready
      ? {
          message:
            redisError ||
            dbError ||
            (!workersOk
              ? "One or more BullMQ workers are not running"
              : undefined),
        }
      : {}),
    details: {
      redis: redisOk ? "ok" : "error",
      db: dbOk ? "ok" : "error",
      workersRunning: workersOk,
      queues: queueNames,
      lastHeartbeatAt,
    },
  };
};

export const startApiWorkerHealthServer = async (
  port: number = workerConfig.healthPort,
  deps?: ApiWorkerReadinessDeps,
): Promise<WorkerHealthServerHandle> => {
  return startWorkerHealthServer({
    service: "pillar-api-worker",
    port,
    checkReadiness: () => checkApiWorkerReadiness(deps),
    renderMetrics: () => apiWorkerMetrics.render(),
    metricsAuthToken: monitoringConfig.metricsAuthToken,
    logger,
  });
};

let heartbeatInterval: NodeJS.Timeout | undefined;
if (!isTestRuntime) {
  void sendHeartbeat();
  heartbeatInterval = setInterval(() => {
    void sendHeartbeat();
  }, HEARTBEAT_INTERVAL_MS);
  heartbeatInterval.unref();

  startApiWorkerHealthServer()
    .then((handle) => {
      workerHealthServer = handle;
    })
    .catch((err) => {
      logger.error(
        { err },
        "[Worker] Failed to start worker HTTP health probe server",
      );
    });
}

const shutdown = async (signal: string) => {
  logger.info(`${signal} received, shutting down workers gracefully...`);
  if (heartbeatInterval) {
    clearInterval(heartbeatInterval);
  }
  if (workerHealthServer) {
    try {
      await workerHealthServer.close();
    } catch (err) {
      logger.warn(
        { err },
        "[Worker] Failed to close health server on shutdown",
      );
    }
  }
  try {
    await connection.del("worker:heartbeat");
  } catch (err) {
    logger.warn({ err }, "[Worker] Failed to remove heartbeat on shutdown");
  }
  await Promise.all(workers.map((w) => w.close()));
  await shutdownOtlpTracer();
  emailService.close?.();
  connection.disconnect();
  try {
    await prisma.$disconnect?.();
  } catch (err) {
    logger.warn(
      { err },
      "[Worker] Failed to disconnect Prisma client on shutdown",
    );
  }
  process.exit(0);
};

if (!isTestRuntime) {
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}
