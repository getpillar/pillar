import { systemQueue } from "./queues.js";
import { logger } from "./logger.js";

export const SCHEDULED_JOBS = {
  CLEANUP_EXPIRED_TOKENS: "cleanup-expired-tokens",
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

    logger.info(
      "[Scheduler] Registered recurring job: cleanup-expired-tokens (cron: 0 3 * * *)",
    );
  } catch (error) {
    logger.error(
      { err: error },
      "[Scheduler] Failed to register recurring maintenance jobs",
    );
  }
}
