import { systemQueue } from "./queues.js";
import { logger } from "./logger.js";

export const SCHEDULED_JOBS = {
  CLEANUP_EXPIRED_TOKENS: "cleanup-expired-tokens",
  PRECOMPUTE_ANALYTICS: "precompute-analytics",
  ARCHIVE_AUDIT_LOGS: "archive-audit-logs",
} as const;

/**
 * Registers recurring system maintenance jobs in BullMQ (systemQueue).
 * Jobs registered with repeatable patterns are deduplicated by BullMQ/Redis.
 */
export async function registerRecurringJobs(): Promise<void> {
  try {
    // Schedule daily expired & revoked refresh token cleanup at 3:00 AM UTC
    await systemQueue.add(
      SCHEDULED_JOBS.CLEANUP_EXPIRED_TOKENS,
      {},
      {
        repeat: { pattern: "0 3 * * *" },
        jobId: "recurring:cleanup-expired-tokens",
        removeOnComplete: true,
        removeOnFail: 10,
      },
    );

    // Schedule daily audit log archival and pruning (> 90 days) at 4:00 AM UTC (STG-1)
    await systemQueue.add(
      SCHEDULED_JOBS.ARCHIVE_AUDIT_LOGS,
      {},
      {
        repeat: { pattern: "0 4 * * *" },
        jobId: "recurring:archive-audit-logs",
        removeOnComplete: true,
        removeOnFail: 10,
      },
    );

    // Schedule periodic analytics precomputation every 10 minutes to maintain warm cache
    await systemQueue.add(
      SCHEDULED_JOBS.PRECOMPUTE_ANALYTICS,
      {},
      {
        repeat: { pattern: "*/10 * * * *" },
        jobId: "recurring:precompute-analytics",
        removeOnComplete: true,
        removeOnFail: 10,
      },
    );

    logger.info(
      "[Scheduler] Registered recurring jobs: cleanup-expired-tokens (0 3 * * *), archive-audit-logs (0 4 * * *), precompute-analytics (*/10 * * * *)",
    );
  } catch (error) {
    logger.error(
      { err: error },
      "[Scheduler] Failed to register recurring maintenance jobs",
    );
  }
}
