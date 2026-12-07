import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  DLQ_ALERTS_PUBSUB_CHANNEL,
  DLQ_ALERTS_REDIS_KEY,
} from "@pillar/config";

const { mockRedis, mockPrisma } = vi.hoisted(() => ({
  mockRedis: {
    status: "ready",
    ping: vi.fn().mockResolvedValue("PONG"),
    set: vi.fn().mockResolvedValue("OK"),
    get: vi.fn().mockResolvedValue(null),
    del: vi.fn().mockResolvedValue(1),
    lpush: vi.fn().mockResolvedValue(1),
    ltrim: vi.fn().mockResolvedValue("OK"),
    publish: vi.fn().mockResolvedValue(1),
    disconnect: vi.fn(),
    on: vi.fn(),
  },
  mockPrisma: {
    $queryRaw: vi.fn().mockResolvedValue([{ "?column?": 1 }]),
    $disconnect: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("bullmq", () => ({
  Queue: vi.fn(function () {
    return {
      add: vi.fn().mockResolvedValue({ id: "mock-job" }),
      close: vi.fn().mockResolvedValue(undefined),
    };
  }),
  Worker: vi.fn(function () {
    return {
      on: vi.fn(),
      close: vi.fn().mockResolvedValue(undefined),
      closing: false,
      isRunning: vi.fn().mockReturnValue(true),
    };
  }),
}));

vi.mock("../common/redis.js", () => ({
  redis: mockRedis,
  createRedisConnection: vi.fn(() => mockRedis),
}));

vi.mock("@pillar/database", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pillar/database")>();
  return {
    ...actual,
    prisma: mockPrisma,
  };
});

import { buildApp } from "../server.js";
import {
  checkAIWorkerReadiness,
  handleAIWorkerJobFailure,
  startAIWorkerHealthServer,
} from "../worker.js";

describe("PillarAI Readiness Probes, AI Worker Health & DLQ Alerting (REL-03)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRedis.status = "ready";
    mockRedis.ping.mockResolvedValue("PONG");
    mockPrisma.$queryRaw.mockResolvedValue([{ "?column?": 1 }]);
  });

  describe("apps/ai HTTP Readiness & Liveness Probes", () => {
    it("allows GET /health/live and GET /health/ready without auth and returns 200 when DB and Redis are healthy", async () => {
      const app = await buildApp();
      try {
        const liveRes = await app.inject({
          method: "GET",
          url: "/health/live",
        });
        expect(liveRes.statusCode).toBe(200);
        expect(liveRes.json()).toEqual({
          status: "ok",
          service: "pillar-ai",
        });

        const readyRes = await app.inject({
          method: "GET",
          url: "/health/ready",
        });
        expect(readyRes.statusCode).toBe(200);
        const body = readyRes.json();
        expect(body.status).toBe("ok");
        expect(body.db).toBe("ok");
        expect(body.redis).toBe("ok");
      } finally {
        await app.close();
      }
    });

    it("returns 503 Service Unavailable on /health/ready when Redis fails or is reconnecting", async () => {
      const app = await buildApp();
      try {
        mockRedis.ping.mockRejectedValueOnce(new Error("Redis unavailable"));
        const res1 = await app.inject({ method: "GET", url: "/health/ready" });
        expect(res1.statusCode).toBe(503);
        expect(res1.json().status).toBe("unhealthy");
        expect(res1.json().redis).toBe("error");

        mockRedis.status = "reconnecting";
        const res2 = await app.inject({ method: "GET", url: "/health/ready" });
        expect(res2.statusCode).toBe(503);
        expect(res2.json().redis).toBe("error");
      } finally {
        await app.close();
      }
    });

    it("returns 503 Service Unavailable on /health/ready when PostgreSQL fails", async () => {
      const app = await buildApp();
      try {
        mockPrisma.$queryRaw.mockRejectedValueOnce(new Error("DB offline"));
        const res = await app.inject({ method: "GET", url: "/health/ready" });
        expect(res.statusCode).toBe(503);
        expect(res.json().status).toBe("unhealthy");
        expect(res.json().db).toBe("error");
      } finally {
        await app.close();
      }
    });
  });

  describe("apps/ai Worker Health Probe & DLQ Alerting", () => {
    it("exposes /health and /health/ready returning 200 when healthy and 503 when Redis fails", async () => {
      let redisUp = true;
      const handle = await startAIWorkerHealthServer(0, {
        getRedisStatus: () => (redisUp ? "ready" : "reconnecting"),
        pingRedis: async () => {
          if (!redisUp) throw new Error("Redis connection closed");
          return "PONG";
        },
        checkDatabase: async () => [{ "?column?": 1 }],
        isWorkerRunning: () => true,
      });

      try {
        const baseUrl = `http://127.0.0.1:${handle.getPort()}`;
        const okRes = await fetch(`${baseUrl}/health`);
        expect(okRes.status).toBe(200);

        redisUp = false;
        const failRes = await fetch(`${baseUrl}/health/ready`);
        expect(failRes.status).toBe(503);
      } finally {
        await handle.close();
      }
    });

    it("checkAIWorkerReadiness reports ready when mocked deps are healthy", async () => {
      const status = await checkAIWorkerReadiness();
      expect(status.ready).toBe(true);
    });

    it("triggers DLQ alert only after max retries are exhausted", async () => {
      const retryRes = await handleAIWorkerJobFailure(
        {
          id: "ai-job-1",
          name: "run-ai-analysis",
          attemptsMade: 1,
          opts: { attempts: 3 },
          data: { tenantId: "t-ai-1" },
        },
        new Error("Rate limit"),
      );
      expect(retryRes.exhausted).toBe(false);
      expect(mockRedis.lpush).not.toHaveBeenCalled();

      const deadRes = await handleAIWorkerJobFailure(
        {
          id: "ai-job-2",
          name: "embed-document",
          attemptsMade: 3,
          opts: { attempts: 3 },
          data: { tenantId: "t-ai-1" },
        },
        new Error("Embedding model unavailable"),
      );
      expect(deadRes.exhausted).toBe(true);
      expect(deadRes.alerted).toBe(true);
      expect(mockRedis.lpush).toHaveBeenCalledWith(
        DLQ_ALERTS_REDIS_KEY,
        expect.stringContaining('"queueName":"pillar-ai"'),
      );
      expect(mockRedis.publish).toHaveBeenCalledWith(
        DLQ_ALERTS_PUBSUB_CHANNEL,
        expect.stringContaining('"jobId":"ai-job-2"'),
      );
    });
  });
});
