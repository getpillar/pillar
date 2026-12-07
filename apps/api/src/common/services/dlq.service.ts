import type { Job, Queue } from "bullmq";
import {
  DLQ_ALERTS_REDIS_KEY,
  getJobMaxAttempts,
  hasExhaustedRetries,
  sanitizeDlqPayload,
  type DlqAlertRecord,
  type DlqJobLike,
} from "@pillar/config";
import {
  analyticsQueue,
  bulkImportsQueue,
  notificationsQueue,
  pillarAIQueue,
  reportsQueue,
  systemQueue,
} from "@/common/queues.js";
import { redis } from "@/common/redis.js";
import { logger } from "@/common/logger.js";

export const MANAGED_QUEUE_NAMES = [
  "notifications",
  "reports",
  "bulk-imports",
  "analytics",
  "system",
  "pillar-ai",
] as const;

export type ManagedQueueName = (typeof MANAGED_QUEUE_NAMES)[number];

const QUEUE_REGISTRY: Readonly<Record<ManagedQueueName, Queue>> = {
  notifications: notificationsQueue,
  reports: reportsQueue,
  "bulk-imports": bulkImportsQueue,
  analytics: analyticsQueue,
  system: systemQueue,
  "pillar-ai": pillarAIQueue,
};

export interface DlqJobSummary {
  id: string;
  queueName: ManagedQueueName;
  name: string;
  tenantId?: string;
  userId?: string;
  attemptsMade: number;
  maxAttempts: number;
  exhausted: boolean;
  failedReason: string;
  timestamp: string | null;
  finishedOn: string | null;
  payloadPreview?: Record<string, unknown>;
}

export interface ListDlqJobsOptions {
  queueName?: ManagedQueueName;
  tenantId?: string;
  exhaustedOnly?: boolean;
  page?: number;
  limit?: number;
}

export interface ListDlqJobsResult {
  jobs: DlqJobSummary[];
  total: number;
  page: number;
  limit: number;
  queueCounts: Record<
    string,
    { failed: number; waiting: number; active: number }
  >;
}

export interface ListDlqAlertsOptions {
  tenantId?: string;
  queueName?: ManagedQueueName;
  limit?: number;
}

export interface ReplayJobResult {
  status: "replayed" | "not_found" | "not_failed";
  queueName: ManagedQueueName;
  jobId: string;
  currentState?: string;
}

export interface BulkReplayResult {
  queueName: ManagedQueueName;
  replayedCount: number;
  replayedIds: string[];
  skippedCount: number;
  errors: Array<{ jobId: string; error: string }>;
}

export interface DiscardJobResult {
  status: "discarded" | "not_found" | "not_failed";
  queueName: ManagedQueueName;
  jobId: string;
  currentState?: string;
}

const MAX_SCAN_PER_QUEUE = 200;

export function isManagedQueueName(name: string): name is ManagedQueueName {
  return (MANAGED_QUEUE_NAMES as readonly string[]).includes(name);
}

export function getManagedQueue(queueName: ManagedQueueName): Queue {
  // eslint-disable-next-line security/detect-object-injection
  return QUEUE_REGISTRY[queueName];
}

function extractJobTenantId(job: Pick<Job, "data">): string | undefined {
  if (!job.data || typeof job.data !== "object") {
    return undefined;
  }
  const tenantId = (job.data as Record<string, unknown>).tenantId;
  return typeof tenantId === "string" && tenantId.trim() !== ""
    ? tenantId
    : undefined;
}

function extractJobUserId(job: Pick<Job, "data">): string | undefined {
  if (!job.data || typeof job.data !== "object") {
    return undefined;
  }
  const userId = (job.data as Record<string, unknown>).userId;
  return typeof userId === "string" && userId.trim() !== ""
    ? userId
    : undefined;
}

function toDlqJobSummary(queueName: ManagedQueueName, job: Job): DlqJobSummary {
  const jobLike = job as unknown as DlqJobLike;
  const attemptsMade =
    typeof job.attemptsMade === "number" ? job.attemptsMade : 0;
  const maxAttempts = getJobMaxAttempts(jobLike);
  const tenantId = extractJobTenantId(job);
  const userId = extractJobUserId(job);

  return {
    id: String(job.id ?? "unknown"),
    queueName,
    name: job.name,
    ...(tenantId ? { tenantId } : {}),
    ...(userId ? { userId } : {}),
    attemptsMade,
    maxAttempts,
    exhausted: hasExhaustedRetries(jobLike),
    failedReason: job.failedReason || "Unknown failure",
    timestamp:
      typeof job.timestamp === "number"
        ? new Date(job.timestamp).toISOString()
        : null,
    finishedOn:
      typeof job.finishedOn === "number"
        ? new Date(job.finishedOn).toISOString()
        : null,
    payloadPreview: sanitizeDlqPayload(job.data),
  };
}

export const dlqService = {
  /**
   * Lists failed/dead-lettered BullMQ jobs across one or all managed queues.
   * When `tenantId` is provided, strictly filters jobs to that tenant.
   */
  listDlqJobs: async (
    options: ListDlqJobsOptions = {},
  ): Promise<ListDlqJobsResult> => {
    const page = Math.max(1, options.page ?? 1);
    const limit = Math.min(100, Math.max(1, options.limit ?? 20));
    const targetQueues: ManagedQueueName[] = options.queueName
      ? [options.queueName]
      : [...MANAGED_QUEUE_NAMES];

    const queueCounts: Record<
      string,
      { failed: number; waiting: number; active: number }
    > = {};
    const allMatched: DlqJobSummary[] = [];

    await Promise.all(
      targetQueues.map(async (qName) => {
        const queue = getManagedQueue(qName);
        const [failedJobs, counts] = await Promise.all([
          queue.getFailed(0, MAX_SCAN_PER_QUEUE - 1),
          queue.getJobCounts("failed", "waiting", "active"),
        ]);

        // eslint-disable-next-line security/detect-object-injection
        queueCounts[qName] = {
          failed: counts.failed ?? 0,
          waiting: counts.waiting ?? 0,
          active: counts.active ?? 0,
        };

        for (const job of failedJobs) {
          if (!job) continue;
          if (
            options.tenantId &&
            extractJobTenantId(job) !== options.tenantId
          ) {
            continue;
          }
          const summary = toDlqJobSummary(qName, job);
          if (options.exhaustedOnly && !summary.exhausted) {
            continue;
          }
          allMatched.push(summary);
        }
      }),
    );

    allMatched.sort((a, b) => {
      const aTime = a.finishedOn ?? a.timestamp ?? "";
      const bTime = b.finishedOn ?? b.timestamp ?? "";
      return bTime.localeCompare(aTime);
    });

    const total = allMatched.length;
    const offset = (page - 1) * limit;
    const jobs = allMatched.slice(offset, offset + limit);

    return {
      jobs,
      total,
      page,
      limit,
      queueCounts,
    };
  },

  /**
   * Lists recent DLQ alert events recorded in Redis when jobs exhausted max retries.
   * Strictly filters by `tenantId` when provided.
   */
  listDlqAlerts: async (
    options: ListDlqAlertsOptions = {},
  ): Promise<DlqAlertRecord[]> => {
    const limit = Math.min(200, Math.max(1, options.limit ?? 50));
    const rawEntries = await redis.lrange(DLQ_ALERTS_REDIS_KEY, 0, 499);
    const parsed: DlqAlertRecord[] = [];

    for (const raw of rawEntries) {
      try {
        const entry = JSON.parse(raw) as DlqAlertRecord;
        if (options.tenantId && entry.tenantId !== options.tenantId) {
          continue;
        }
        if (options.queueName && entry.queueName !== options.queueName) {
          continue;
        }
        parsed.push(entry);
        if (parsed.length >= limit) {
          break;
        }
      } catch {
        // Skip malformed historical alert entries
      }
    }

    return parsed;
  },

  /**
   * Replays a single failed BullMQ job by moving it back to the waiting queue.
   * When `tenantId` is provided, rejects jobs belonging to other tenants or global jobs.
   */
  replayFailedJob: async (
    queueName: ManagedQueueName,
    jobId: string,
    options: { tenantId?: string } = {},
  ): Promise<ReplayJobResult> => {
    const queue = getManagedQueue(queueName);
    const job = await queue.getJob(jobId);

    if (!job) {
      return { status: "not_found", queueName, jobId };
    }

    if (options.tenantId && extractJobTenantId(job) !== options.tenantId) {
      return { status: "not_found", queueName, jobId };
    }

    const state = await job.getState();
    if (state !== "failed") {
      return {
        status: "not_failed",
        queueName,
        jobId,
        currentState: state,
      };
    }

    await job.retry("failed");
    logger.info(
      { queueName, jobId, jobName: job.name, tenantId: options.tenantId },
      "[DLQ] Replayed failed BullMQ job",
    );

    return { status: "replayed", queueName, jobId };
  },

  /**
   * Bulk-replays failed BullMQ jobs in a queue.
   * When `tenantId` is provided, strictly scopes replay to jobs owned by that tenant.
   */
  replayFailedJobs: async (
    queueName: ManagedQueueName,
    options: {
      tenantId?: string;
      limit?: number;
      exhaustedOnly?: boolean;
    } = {},
  ): Promise<BulkReplayResult> => {
    const queue = getManagedQueue(queueName);
    const limit = Math.min(100, Math.max(1, options.limit ?? 50));
    const failedJobs = await queue.getFailed(0, MAX_SCAN_PER_QUEUE - 1);

    const replayedIds: string[] = [];
    const errors: Array<{ jobId: string; error: string }> = [];
    let skippedCount = 0;

    for (const job of failedJobs) {
      if (!job) continue;
      if (options.tenantId && extractJobTenantId(job) !== options.tenantId) {
        continue;
      }
      if (
        options.exhaustedOnly &&
        !hasExhaustedRetries(job as unknown as DlqJobLike)
      ) {
        skippedCount++;
        continue;
      }
      if (replayedIds.length >= limit) {
        skippedCount++;
        continue;
      }

      const idStr = String(job.id ?? "unknown");
      try {
        await job.retry("failed");
        replayedIds.push(idStr);
      } catch (err: unknown) {
        errors.push({
          jobId: idStr,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    logger.info(
      {
        queueName,
        tenantId: options.tenantId,
        replayedCount: replayedIds.length,
        errorCount: errors.length,
        skippedCount,
      },
      "[DLQ] Bulk replay completed",
    );

    return {
      queueName,
      replayedCount: replayedIds.length,
      replayedIds,
      skippedCount,
      errors,
    };
  },

  /**
   * Discards (removes) a failed poison-pill BullMQ job from the failed set.
   * When `tenantId` is provided, rejects jobs belonging to other tenants or global jobs.
   */
  discardFailedJob: async (
    queueName: ManagedQueueName,
    jobId: string,
    options: { tenantId?: string } = {},
  ): Promise<DiscardJobResult> => {
    const queue = getManagedQueue(queueName);
    const job = await queue.getJob(jobId);

    if (!job) {
      return { status: "not_found", queueName, jobId };
    }

    if (options.tenantId && extractJobTenantId(job) !== options.tenantId) {
      return { status: "not_found", queueName, jobId };
    }

    const state = await job.getState();
    if (state !== "failed") {
      return {
        status: "not_failed",
        queueName,
        jobId,
        currentState: state,
      };
    }

    await job.remove();
    logger.info(
      { queueName, jobId, jobName: job.name, tenantId: options.tenantId },
      "[DLQ] Discarded failed BullMQ job",
    );

    return { status: "discarded", queueName, jobId };
  },
};
