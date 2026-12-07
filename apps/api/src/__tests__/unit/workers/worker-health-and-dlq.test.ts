import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  DLQ_ALERTS_PUBSUB_CHANNEL,
  DLQ_ALERTS_REDIS_KEY,
} from "@pillar/config";

const { mockRedisConn, mockWorkers } = vi.hoisted(() => {
  return {
    mockRedisConn: {
      status: "ready",
      ping: vi.fn().mockResolvedValue("PONG"),
      set: vi.fn().mockResolvedValue("OK"),
      del: vi.fn().mockResolvedValue(1),
      lpush: vi.fn().mockResolvedValue(1),
      ltrim: vi.fn().mockResolvedValue("OK"),
      publish: vi.fn().mockResolvedValue(1),
      disconnect: vi.fn(),
    },
    mockWorkers: [] as Array<{
      on: ReturnType<typeof vi.fn>;
      close: ReturnType<typeof vi.fn>;
      closing: boolean;
      isRunning: ReturnType<typeof vi.fn>;
    }>,
  };
});

vi.mock("bullmq", () => ({
  Queue: vi.fn(function () {
    return {
      add: vi.fn().mockResolvedValue({ id: "mock-job" }),
      close: vi.fn().mockResolvedValue(undefined),
    };
  }),
  Worker: vi.fn(function () {
    const instance = {
      on: vi.fn(),
      close: vi.fn().mockResolvedValue(undefined),
      closing: false,
      isRunning: vi.fn().mockReturnValue(true),
    };
    mockWorkers.push(instance);
    return instance;
  }),
}));

vi.mock("@/common/redis.js", () => ({
  redis: mockRedisConn,
  createRedisConnection: vi.fn(() => mockRedisConn),
}));

vi.mock("@pillar/database", () => ({
  prisma: {
    $queryRaw: vi.fn().mockResolvedValue([{ "?column?": 1 }]),
    $disconnect: vi.fn().mockResolvedValue(undefined),
  },
  tenantContext: {
    run: vi.fn((_ctx, fn) => fn()),
  },
  runInTransaction: vi.fn(),
  appendTamperEvidentAuditLog: vi.fn(),
}));

import {
  checkApiWorkerReadiness,
  handleApiWorkerJobFailure,
  startApiWorkerHealthServer,
} from "@/worker.js";

describe("API Worker Health Probe Server & DLQ Failure Handling (REL-03)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRedisConn.status = "ready";
    mockRedisConn.ping.mockResolvedValue("PONG");
  });

  it("reports healthy HTTP 200 on /health, /health/ready, and /health/live, and 503 when Redis or DB fails", async () => {
    let redisHealthy = true;
    let dbHealthy = true;
    let workersHealthy = true;

    const handle = await startApiWorkerHealthServer(0, {
      getRedisStatus: () => (redisHealthy ? "ready" : "reconnecting"),
      pingRedis: async () => {
        if (!redisHealthy) throw new Error("Redis down");
        return "PONG";
      },
      checkDatabase: async () => {
        if (!dbHealthy) throw new Error("DB down");
        return [{ "?column?": 1 }];
      },
      areWorkersRunning: () => workersHealthy,
    });

    try {
      const baseUrl = `http://127.0.0.1:${handle.getPort()}`;

      // 1. Healthy
      const healthRes = await fetch(`${baseUrl}/health`);
      expect(healthRes.status).toBe(200);
      expect((await healthRes.json()).status).toBe("ok");

      const liveRes = await fetch(`${baseUrl}/health/live`);
      expect(liveRes.status).toBe(200);

      // 2. Redis down -> 503
      redisHealthy = false;
      const redisDownRes = await fetch(`${baseUrl}/health/ready`);
      expect(redisDownRes.status).toBe(503);
      expect((await redisDownRes.json()).status).toBe("unhealthy");

      // 3. Redis recovers, DB down -> 503
      redisHealthy = true;
      dbHealthy = false;
      const dbDownRes = await fetch(`${baseUrl}/health`);
      expect(dbDownRes.status).toBe(503);

      // 4. DB recovers, BullMQ workers stopped -> 503
      dbHealthy = true;
      workersHealthy = false;
      const workerDownRes = await fetch(`${baseUrl}/health`);
      expect(workerDownRes.status).toBe(503);

      // Liveness stays 200 while event loop responds
      const stillLive = await fetch(`${baseUrl}/health/live`);
      expect(stillLive.status).toBe(200);
    } finally {
      await handle.close();
    }
  });

  it("checkApiWorkerReadiness reflects underlying worker state", async () => {
    const ok = await checkApiWorkerReadiness();
    expect(ok.ready).toBe(true);
    expect(ok.status).toBe("ok");
  });

  it("only emits DLQ alert to Redis after max retries are exhausted", async () => {
    const intermediate = await handleApiWorkerJobFailure(
      "notifications",
      {
        id: "job-int",
        name: "send-email",
        attemptsMade: 1,
        opts: { attempts: 3 },
        data: { tenantId: "t1" },
      },
      new Error("Temporary failure"),
    );
    expect(intermediate.exhausted).toBe(false);
    expect(mockRedisConn.lpush).not.toHaveBeenCalled();

    const exhausted = await handleApiWorkerJobFailure(
      "notifications",
      {
        id: "job-final",
        name: "send-email",
        attemptsMade: 3,
        opts: { attempts: 3 },
        data: { tenantId: "t1" },
      },
      new Error("Permanent failure"),
    );
    expect(exhausted.exhausted).toBe(true);
    expect(exhausted.alerted).toBe(true);
    expect(mockRedisConn.lpush).toHaveBeenCalledWith(
      DLQ_ALERTS_REDIS_KEY,
      expect.stringContaining('"jobId":"job-final"'),
    );
    expect(mockRedisConn.publish).toHaveBeenCalledWith(
      DLQ_ALERTS_PUBSUB_CHANNEL,
      expect.stringContaining('"tenantId":"t1"'),
    );
  });
});
