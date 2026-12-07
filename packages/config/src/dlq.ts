export const DLQ_ALERTS_REDIS_KEY = "dlq:alerts";
export const DLQ_ALERTS_PUBSUB_CHANNEL = "dlq:alerts:channel";
export const DEFAULT_DLQ_MAX_ALERTS = 500;

export interface DlqJobLike {
  id?: string | number;
  name: string;
  queueName?: string;
  data?: unknown;
  attemptsMade?: number;
  opts?: {
    attempts?: number;
  };
  timestamp?: number;
  finishedOn?: number;
  failedReason?: string;
  stacktrace?: string[];
}

export interface DlqAlertRecord {
  id: string;
  queueName: string;
  jobId: string;
  jobName: string;
  tenantId?: string;
  userId?: string;
  attemptsMade: number;
  maxAttempts: number;
  failedReason: string;
  timestamp: string;
  payloadPreview?: Record<string, unknown>;
}

export interface DlqRedisLike {
  lpush?: (key: string, ...values: string[]) => Promise<number>;
  ltrim?: (key: string, start: number, stop: number) => Promise<string>;
  publish?: (channel: string, message: string) => Promise<number>;
}

export interface DlqLoggerLike {
  warn: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
}

const SENSITIVE_KEY_PATTERN =
  /(password|secret|token|apikey|api_key|pass|authorization|cookie|credential|privatekey|private_key|encryptionkey|encryption_key)/i;
const MAX_STRING_PREVIEW_LEN = 256;
const MAX_ARRAY_PREVIEW_LEN = 10;
const MAX_OBJECT_KEYS_PREVIEW = 20;

/**
 * Returns the effective max attempts configured for a BullMQ job.
 * Defaults to 1 when `opts.attempts` is omitted or non-positive.
 */
export function getJobMaxAttempts(
  job?: Pick<DlqJobLike, "opts"> | null,
): number {
  const raw = job?.opts?.attempts;
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0
    ? Math.floor(raw)
    : 1;
}

/**
 * Returns true once a failed BullMQ job has exhausted all configured retry attempts.
 */
export function hasExhaustedRetries(
  job?: Pick<DlqJobLike, "attemptsMade" | "opts"> | null,
): boolean {
  if (!job) {
    return false;
  }
  const attemptsMade =
    typeof job.attemptsMade === "number" && Number.isFinite(job.attemptsMade)
      ? job.attemptsMade
      : 0;
  return attemptsMade >= getJobMaxAttempts(job);
}

function sanitizeValue(value: unknown, depth: number): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === "string") {
    return value.length > MAX_STRING_PREVIEW_LEN
      ? `${value.slice(0, MAX_STRING_PREVIEW_LEN)}...[truncated]`
      : value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (depth >= 3) {
    return "[MaxDepth]";
  }
  if (Array.isArray(value)) {
    const sliced = value
      .slice(0, MAX_ARRAY_PREVIEW_LEN)
      .map((item) => sanitizeValue(item, depth + 1));
    if (value.length > MAX_ARRAY_PREVIEW_LEN) {
      sliced.push(`...(+${value.length - MAX_ARRAY_PREVIEW_LEN} more)`);
    }
    return sliced;
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>).slice(
      0,
      MAX_OBJECT_KEYS_PREVIEW,
    );
    for (const [key, val] of entries) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        // eslint-disable-next-line security/detect-object-injection
        out[key] = "[REDACTED]";
      } else {
        // eslint-disable-next-line security/detect-object-injection
        out[key] = sanitizeValue(val, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

/**
 * Redacts sensitive fields and truncates large values before storing or returning
 * BullMQ job payloads in DLQ inspection responses or alert records.
 */
export function sanitizeDlqPayload(
  data: unknown,
): Record<string, unknown> | undefined {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return undefined;
  }
  return sanitizeValue(data, 0) as Record<string, unknown>;
}

/**
 * Constructs a structured dead-letter alert record for a permanently failed BullMQ job.
 */
export function buildDlqAlertRecord(
  queueName: string,
  job: DlqJobLike,
  error: Error,
): DlqAlertRecord {
  const dataObj =
    job.data && typeof job.data === "object"
      ? (job.data as Record<string, unknown>)
      : undefined;
  const tenantId =
    typeof dataObj?.tenantId === "string" && dataObj.tenantId.trim() !== ""
      ? dataObj.tenantId
      : undefined;
  const userId =
    typeof dataObj?.userId === "string" && dataObj.userId.trim() !== ""
      ? dataObj.userId
      : undefined;

  const jobId = job.id !== undefined ? String(job.id) : "unknown";
  const maxAttempts = getJobMaxAttempts(job);
  const attemptsMade =
    typeof job.attemptsMade === "number" ? job.attemptsMade : maxAttempts;

  return {
    id: `${queueName}:${jobId}:${Date.now()}`,
    queueName,
    jobId,
    jobName: job.name,
    ...(tenantId ? { tenantId } : {}),
    ...(userId ? { userId } : {}),
    attemptsMade,
    maxAttempts,
    failedReason: error?.message || job.failedReason || "Unknown job failure",
    timestamp: new Date().toISOString(),
    payloadPreview: sanitizeDlqPayload(job.data),
  };
}

export interface RecordAndAlertDlqFailureOptions {
  queueName: string;
  job?: DlqJobLike | null;
  error: Error;
  redis?: DlqRedisLike;
  logger?: DlqLoggerLike;
  webhookUrl?: string;
  maxAlerts?: number;
  onCaptureException?: (error: Error, alert: DlqAlertRecord) => void;
}

export interface RecordAndAlertDlqFailureResult {
  exhausted: boolean;
  alerted: boolean;
  record?: DlqAlertRecord;
}

/**
 * Handles a BullMQ worker `failed` event:
 * - Intermediate failures (retries remaining) are logged without firing DLQ alerts.
 * - Exhausted failures (attemptsMade >= maxAttempts) emit a structured DLQ alert log,
 *   capture via optional Sentry callback, persist a bounded alert record to Redis,
 *   publish a real-time alert notification on Redis Pub/Sub, and dispatch an optional
 *   operational webhook alert.
 */
export async function recordAndAlertDlqFailure(
  options: RecordAndAlertDlqFailureOptions,
): Promise<RecordAndAlertDlqFailureResult> {
  const {
    queueName,
    job,
    error,
    redis,
    logger,
    webhookUrl,
    maxAlerts = DEFAULT_DLQ_MAX_ALERTS,
    onCaptureException,
  } = options;

  if (!job) {
    logger?.error(
      { queueName, err: error },
      `[Worker:${queueName}] Job failed without job metadata: ${error.message}`,
    );
    return { exhausted: false, alerted: false };
  }

  const maxAttempts = getJobMaxAttempts(job);
  const attemptsMade = job.attemptsMade ?? 0;

  if (!hasExhaustedRetries(job)) {
    logger?.warn(
      {
        queueName,
        jobId: job.id,
        jobName: job.name,
        attemptsMade,
        maxAttempts,
        errorMsg: error.message,
      },
      `[Worker:${queueName}] Job ${job.id} failed on attempt ${attemptsMade}/${maxAttempts}; retry scheduled`,
    );
    return { exhausted: false, alerted: false };
  }

  const record = buildDlqAlertRecord(queueName, job, error);

  logger?.error(
    {
      dlqAlert: record,
      err: error,
    },
    `[DLQ Alert] [${queueName}] Job ${record.jobId} (${record.jobName}) exhausted all ${maxAttempts} attempt(s): ${record.failedReason}`,
  );

  if (onCaptureException) {
    try {
      onCaptureException(error, record);
    } catch (captureErr) {
      logger?.warn(
        { err: captureErr, jobId: record.jobId, queueName },
        "[DLQ Alert] Failed to forward exception to error tracker",
      );
    }
  }

  const serialized = JSON.stringify(record);

  if (redis) {
    try {
      if (typeof redis.lpush === "function") {
        await redis.lpush(DLQ_ALERTS_REDIS_KEY, serialized);
      }
      if (typeof redis.ltrim === "function") {
        await redis.ltrim(DLQ_ALERTS_REDIS_KEY, 0, Math.max(0, maxAlerts - 1));
      }
      if (typeof redis.publish === "function") {
        await redis.publish(DLQ_ALERTS_PUBSUB_CHANNEL, serialized);
      }
    } catch (redisErr) {
      logger?.warn(
        { err: redisErr, jobId: record.jobId, queueName },
        "[DLQ Alert] Failed to persist DLQ alert to Redis",
      );
    }
  }

  if (webhookUrl) {
    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "bullmq.dlq.exhausted",
          alert: record,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) {
        logger?.warn(
          { status: response.status, jobId: record.jobId, queueName },
          "[DLQ Alert] Alert webhook responded with non-2xx status",
        );
      }
    } catch (webhookErr) {
      logger?.warn(
        { err: webhookErr, jobId: record.jobId, queueName },
        "[DLQ Alert] Failed to dispatch DLQ webhook alert",
      );
    }
  }

  return { exhausted: true, alerted: true, record };
}
