/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  DLQ_ALERTS_PUBSUB_CHANNEL,
  DLQ_ALERTS_REDIS_KEY,
  hasExhaustedRetries,
  recordAndAlertDlqFailure,
  sanitizeDlqPayload,
} from "@pillar/config";

const { mockQueues, mockRedis } = vi.hoisted(() => {
  const makeQueue = (name: string) => ({
    name,
    getFailed: vi.fn().mockResolvedValue([]),
    getJobCounts: vi
      .fn()
      .mockResolvedValue({ failed: 0, waiting: 0, active: 0 }),
    getJob: vi.fn().mockResolvedValue(null),
    close: vi.fn().mockResolvedValue(undefined),
  });

  return {
    mockQueues: {
      notifications: makeQueue("notifications"),
      reports: makeQueue("reports"),
      "bulk-imports": makeQueue("bulk-imports"),
      analytics: makeQueue("analytics"),
      system: makeQueue("system"),
      "pillar-ai": makeQueue("pillar-ai"),
    },
    mockRedis: {
      lrange: vi.fn().mockResolvedValue([]),
      lpush: vi.fn().mockResolvedValue(1),
      ltrim: vi.fn().mockResolvedValue("OK"),
      publish: vi.fn().mockResolvedValue(1),
      disconnect: vi.fn(),
    },
  };
});

vi.mock("@/common/queues.js", () => ({
  notificationsQueue: mockQueues.notifications,
  reportsQueue: mockQueues.reports,
  bulkImportsQueue: mockQueues["bulk-imports"],
  analyticsQueue: mockQueues.analytics,
  systemQueue: mockQueues.system,
  pillarAIQueue: mockQueues["pillar-ai"],
}));

vi.mock("@/common/redis.js", () => ({
  redis: mockRedis,
  createRedisConnection: vi.fn(() => mockRedis),
}));

import { dlqService } from "@/common/services/dlq.service.js";
import { runDlqCli } from "@/scripts/dlq.js";

function createMockJob(overrides: Record<string, unknown> = {}) {
  return {
    id: "job-1",
    name: "send-email",
    data: { tenantId: "tenant-1", userId: "user-1", to: "ops@example.com" },
    attemptsMade: 3,
    opts: { attempts: 3 },
    failedReason: "SMTP timeout",
    timestamp: 1700000000000,
    finishedOn: 1700000005000,
    getState: vi.fn().mockResolvedValue("failed"),
    retry: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("DLQ Alerting, Inspection & Replay Service (REL-03)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const q of Object.values(mockQueues)) {
      q.getFailed.mockResolvedValue([]);
      q.getJobCounts.mockResolvedValue({ failed: 0, waiting: 0, active: 0 });
      q.getJob.mockResolvedValue(null);
    }
    mockRedis.lrange.mockResolvedValue([]);
  });

  describe("hasExhaustedRetries & recordAndAlertDlqFailure", () => {
    it("does not fire DLQ alerts while retries remain", async () => {
      const captureSpy = vi.fn();
      const logger = { warn: vi.fn(), error: vi.fn() };

      const result = await recordAndAlertDlqFailure({
        queueName: "notifications",
        job: {
          id: "j-retry",
          name: "send-email",
          attemptsMade: 1,
          opts: { attempts: 3 },
          data: { tenantId: "tenant-1" },
        },
        error: new Error("Transient error"),
        redis: mockRedis,
        logger,
        onCaptureException: captureSpy,
      });

      expect(result.exhausted).toBe(false);
      expect(result.alerted).toBe(false);
      expect(mockRedis.lpush).not.toHaveBeenCalled();
      expect(mockRedis.publish).not.toHaveBeenCalled();
      expect(captureSpy).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledTimes(1);
    });

    it("triggers DLQ alert, Redis persistence, Pub/Sub publish, Sentry capture, and webhook when max retries exhausted", async () => {
      const captureSpy = vi.fn();
      const logger = { warn: vi.fn(), error: vi.fn() };
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(new Response("ok", { status: 200 }));

      const job = {
        id: "j-dead",
        name: "send-email",
        attemptsMade: 3,
        opts: { attempts: 3 },
        data: {
          tenantId: "tenant-1",
          userId: "user-9",
          apiKey: "super-secret-value",
          to: "user@example.com",
        },
      };

      expect(hasExhaustedRetries(job)).toBe(true);

      const result = await recordAndAlertDlqFailure({
        queueName: "notifications",
        job,
        error: new Error("Permanent SMTP rejection"),
        redis: mockRedis,
        logger,
        webhookUrl: "https://alerts.example.com/webhook",
        maxAlerts: 100,
        onCaptureException: captureSpy,
      });

      expect(result.exhausted).toBe(true);
      expect(result.alerted).toBe(true);
      expect(result.record?.payloadPreview?.apiKey).toBe("[REDACTED]");
      expect(result.record?.payloadPreview?.to).toBe("user@example.com");

      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(captureSpy).toHaveBeenCalledTimes(1);
      expect(mockRedis.lpush).toHaveBeenCalledWith(
        DLQ_ALERTS_REDIS_KEY,
        expect.stringContaining('"jobId":"j-dead"'),
      );
      expect(mockRedis.ltrim).toHaveBeenCalledWith(DLQ_ALERTS_REDIS_KEY, 0, 99);
      expect(mockRedis.publish).toHaveBeenCalledWith(
        DLQ_ALERTS_PUBSUB_CHANNEL,
        expect.stringContaining('"queueName":"notifications"'),
      );
      expect(fetchMock).toHaveBeenCalledWith(
        "https://alerts.example.com/webhook",
        expect.objectContaining({ method: "POST" }),
      );

      fetchMock.mockRestore();
    });

    it("redacts nested secret keys in sanitizeDlqPayload", () => {
      const sanitized = sanitizeDlqPayload({
        tenantId: "t1",
        password: "secret",
        nested: {
          accessToken: "jwt-123",
          safeField: "visible",
        },
      });

      expect(sanitized).toEqual({
        tenantId: "t1",
        password: "[REDACTED]",
        nested: {
          accessToken: "[REDACTED]",
          safeField: "visible",
        },
      });
    });
  });

  describe("dlqService tenant isolation & replay", () => {
    it("filters failed jobs strictly by tenantId and redacts sensitive fields", async () => {
      mockQueues.notifications.getFailed.mockResolvedValueOnce([
        createMockJob({
          id: "job-t1",
          data: { tenantId: "tenant-1", token: "secret-abc", to: "a@b.com" },
          attemptsMade: 3,
          opts: { attempts: 3 },
        }),
        createMockJob({
          id: "job-t2",
          data: { tenantId: "tenant-2", to: "other@b.com" },
          attemptsMade: 3,
          opts: { attempts: 3 },
        }),
        createMockJob({
          id: "job-global",
          data: {},
          attemptsMade: 1,
          opts: { attempts: 3 },
        }),
      ]);
      mockQueues.notifications.getJobCounts.mockResolvedValueOnce({
        failed: 3,
        waiting: 1,
        active: 0,
      });

      const res = await dlqService.listDlqJobs({
        queueName: "notifications",
        tenantId: "tenant-1",
      });

      expect(res.total).toBe(1);
      expect(res.jobs).toHaveLength(1);
      expect(res.jobs[0]?.id).toBe("job-t1");
      expect(res.jobs[0]?.exhausted).toBe(true);
      expect(res.jobs[0]?.payloadPreview?.token).toBe("[REDACTED]");
    });

    it("refuses cross-tenant job replay by returning not_found", async () => {
      const otherTenantJob = createMockJob({
        id: "job-other",
        data: { tenantId: "tenant-2" },
      });
      mockQueues.reports.getJob.mockResolvedValueOnce(otherTenantJob);

      const res = await dlqService.replayFailedJob("reports", "job-other", {
        tenantId: "tenant-1",
      });

      expect(res.status).toBe("not_found");
      expect(otherTenantJob.retry).not.toHaveBeenCalled();
    });

    it("replays a failed job belonging to the caller tenant", async () => {
      const ownJob = createMockJob({
        id: "job-own",
        data: { tenantId: "tenant-1" },
      });
      mockQueues.reports.getJob.mockResolvedValueOnce(ownJob);

      const res = await dlqService.replayFailedJob("reports", "job-own", {
        tenantId: "tenant-1",
      });

      expect(res.status).toBe("replayed");
      expect(ownJob.retry).toHaveBeenCalledWith("failed");
    });

    it("returns not_failed when attempting to replay a non-failed job", async () => {
      const activeJob = createMockJob({
        id: "job-active",
        data: { tenantId: "tenant-1" },
        getState: vi.fn().mockResolvedValue("active"),
      });
      mockQueues.system.getJob.mockResolvedValueOnce(activeJob);

      const res = await dlqService.replayFailedJob("system", "job-active", {
        tenantId: "tenant-1",
      });

      expect(res).toEqual({
        status: "not_failed",
        queueName: "system",
        jobId: "job-active",
        currentState: "active",
      });
      expect(activeJob.retry).not.toHaveBeenCalled();
    });

    it("bulk-replays only matching tenant jobs up to limit", async () => {
      const j1 = createMockJob({ id: "j1", data: { tenantId: "tenant-1" } });
      const j2 = createMockJob({ id: "j2", data: { tenantId: "tenant-2" } });
      const j3 = createMockJob({
        id: "j3",
        data: { tenantId: "tenant-1" },
        attemptsMade: 1,
        opts: { attempts: 3 },
      });
      mockQueues.analytics.getFailed.mockResolvedValueOnce([j1, j2, j3]);

      const res = await dlqService.replayFailedJobs("analytics", {
        tenantId: "tenant-1",
        exhaustedOnly: true,
        limit: 10,
      });

      expect(res.replayedCount).toBe(1);
      expect(res.replayedIds).toEqual(["j1"]);
      expect(res.skippedCount).toBe(1);
      expect(j1.retry).toHaveBeenCalledWith("failed");
      expect(j2.retry).not.toHaveBeenCalled();
      expect(j3.retry).not.toHaveBeenCalled();
    });

    it("discards a failed job for the owning tenant and rejects cross-tenant discard", async () => {
      const otherJob = createMockJob({
        id: "j-other",
        data: { tenantId: "tenant-2" },
      });
      mockQueues.system.getJob.mockResolvedValueOnce(otherJob);

      const denied = await dlqService.discardFailedJob("system", "j-other", {
        tenantId: "tenant-1",
      });
      expect(denied.status).toBe("not_found");
      expect(otherJob.remove).not.toHaveBeenCalled();

      const ownJob = createMockJob({
        id: "j-own",
        data: { tenantId: "tenant-1" },
      });
      mockQueues.system.getJob.mockResolvedValueOnce(ownJob);

      const allowed = await dlqService.discardFailedJob("system", "j-own", {
        tenantId: "tenant-1",
      });
      expect(allowed.status).toBe("discarded");
      expect(ownJob.remove).toHaveBeenCalledTimes(1);
    });
  });

  describe("runDlqCli", () => {
    it("supports inspect and retry-all commands", async () => {
      const stdoutSpy = vi
        .spyOn(process.stdout, "write")
        .mockImplementation(() => true);

      const j1 = createMockJob({ id: "cli-1", data: { tenantId: "t-cli" } });
      mockQueues.system.getFailed.mockResolvedValueOnce([j1]);
      mockQueues.system.getJobCounts.mockResolvedValueOnce({
        failed: 1,
        waiting: 0,
        active: 0,
      });

      const inspectCode = await runDlqCli(["inspect", "--queue", "system"]);
      expect(inspectCode).toBe(0);

      mockQueues.system.getFailed.mockResolvedValueOnce([j1]);
      const retryCode = await runDlqCli(["retry-all", "--queue", "system"]);
      expect(retryCode).toBe(0);
      expect(j1.retry).toHaveBeenCalledWith("failed");

      stdoutSpy.mockRestore();
    });

    it("rejects invalid queue names", async () => {
      await expect(
        runDlqCli(["inspect", "--queue", "non-existent-queue"]),
      ).rejects.toThrow(/Invalid queue/);
    });
  });
});
