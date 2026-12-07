/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { healthService } from "@/modules/health/services/health.service.js";
import { prisma } from "@pillar/database";
import { redis } from "@/common/redis.js";
import { systemQueue, notificationsQueue } from "@/common/queues.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    $queryRaw: vi.fn(),
  },
}));

vi.mock("@/common/redis.js", () => ({
  redis: {
    ping: vi.fn(),
    get: vi.fn(),
  },
}));

vi.mock("@/common/queues.js", () => ({
  systemQueue: {
    client: Promise.resolve({}),
  },
  notificationsQueue: {
    client: Promise.resolve({}),
  },
}));

describe("Comprehensive Health Check Service (Rank 19)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    healthService.clearCache();

    // Default: all components healthy
    (prisma.$queryRaw as any).mockResolvedValue([{ "?column?": 1 }]);
    (redis.ping as any).mockResolvedValue("PONG");
    (redis.get as any).mockResolvedValue(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        pid: 1234,
        uptime: 100,
        queues: ["notifications", "reports", "system"],
        status: "active",
      }),
    );
    (systemQueue as any).client = Promise.resolve({});
    (notificationsQueue as any).client = Promise.resolve({});
  });

  describe("All Dependencies Healthy", () => {
    it("returns HTTP 200 and status 'ok' when all dependencies are responsive", async () => {
      const { response, statusCode } = await healthService.checkHealth({
        skipCache: true,
      });

      expect(statusCode).toBe(200);
      expect(response.status).toBe("ok");
      expect(response).toHaveProperty("timestamp");
      expect(response).toHaveProperty("uptime");
      expect(response).toHaveProperty("version");
      expect(response).toHaveProperty("environment");
      expect(response).toHaveProperty("nodeVersion");
      expect(response.nodeVersion).toBe(process.version);
      expect(response.services.database.status).toBe("healthy");
      expect(response.services.database.latencyMs).toBeGreaterThanOrEqual(0);
      expect(response.services.redis.status).toBe("healthy");
      expect(response.services.redis.latencyMs).toBeGreaterThanOrEqual(0);
      expect(response.services.queues.status).toBe("healthy");
      expect(response.services.worker.status).toBe("healthy");
      expect(response.services.worker.details?.pid).toBe(1234);
    });
  });

  describe("Critical Dependency Failures (PostgreSQL)", () => {
    it("returns HTTP 503 and status 'unhealthy' when database fails", async () => {
      (prisma.$queryRaw as any).mockRejectedValueOnce(
        new Error("Connection refused to PostgreSQL on port 5432"),
      );

      const { response, statusCode } = await healthService.checkHealth({
        skipCache: true,
      });

      expect(statusCode).toBe(503);
      expect(response.status).toBe("unhealthy");
      expect(response.db).toBe("error");
      expect(response.services.database.status).toBe("unhealthy");
      expect(response.services.database.message).toContain(
        "Connection refused to PostgreSQL",
      );
      // Redis is still healthy
      expect(response.services.redis.status).toBe("healthy");
      expect(response.redis).toBe("ok");
    });
  });

  describe("Redis & Non-Critical Failures with Graceful Degradation", () => {
    it("returns HTTP 200 and status 'ok' in standard mode when Redis ping fails", async () => {
      (redis.ping as any).mockRejectedValueOnce(
        new Error("Redis connection timed out"),
      );

      const { response, statusCode } = await healthService.checkHealth({
        skipCache: true,
      });

      expect(statusCode).toBe(200);
      expect(response.status).toBe("ok");
      expect(response.redis).toBe("error");
      expect(response.services.redis.status).toBe("degraded");
      expect(response.services.redis.message).toContain(
        "Redis connection timed out",
      );
    });

    it("returns HTTP 200 and status 'degraded' in strict mode when Redis ping fails", async () => {
      (redis.ping as any).mockRejectedValueOnce(
        new Error("Redis connection timed out"),
      );

      const { response, statusCode } = await healthService.checkHealth({
        skipCache: true,
        strict: true,
      });

      expect(statusCode).toBe(200);
      expect(response.status).toBe("degraded");
      expect(response.redis).toBe("error");
      expect(response.services.redis.status).toBe("degraded");
      expect(response.services.redis.message).toContain(
        "Redis connection timed out",
      );
    });

    it("returns HTTP 200 and marks Redis degraded if unexpected ping response", async () => {
      (redis.ping as any).mockResolvedValueOnce("NOAUTH");

      const { response, statusCode } = await healthService.checkHealth({
        skipCache: true,
      });

      expect(statusCode).toBe(200);
      expect(response.status).toBe("ok");
      expect(response.redis).toBe("error");
      expect(response.services.redis.status).toBe("degraded");
      expect(response.services.redis.message).toContain(
        "Unexpected Redis ping response",
      );
    });

    it("returns HTTP 200 and status 'degraded' in strict mode when background worker heartbeat is missing", async () => {
      (redis.get as any).mockResolvedValueOnce(null);

      const { response, statusCode } = await healthService.checkHealth({
        skipCache: true,
        strict: true,
      });

      expect(statusCode).toBe(200);
      expect(response.status).toBe("degraded");
      expect(response.services.database.status).toBe("healthy");
      expect(response.services.redis.status).toBe("healthy");
      expect(response.services.worker.status).toBe("degraded");
      expect(response.services.worker.message).toContain(
        "No active worker heartbeat found",
      );
    });

    it("returns HTTP 200 and status 'degraded' in strict mode when queues are not connected", async () => {
      (systemQueue as any).client = Promise.resolve(null);

      const { response, statusCode } = await healthService.checkHealth({
        skipCache: true,
        strict: true,
      });

      expect(statusCode).toBe(200);
      expect(response.status).toBe("degraded");
      expect(response.services.queues.status).toBe("degraded");
    });
  });

  describe("In-Memory Caching & Throttling", () => {
    it("serves cached result on rapid repeated checks", async () => {
      const first = await healthService.checkHealth();
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      expect(redis.ping).toHaveBeenCalledTimes(1);

      const second = await healthService.checkHealth();
      expect(second.response).toEqual(first.response);
      // Calls to DB and Redis should not increment
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      expect(redis.ping).toHaveBeenCalledTimes(1);
    });

    it("bypasses cache when skipCache option is true", async () => {
      await healthService.checkHealth();
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);

      await healthService.checkHealth({ skipCache: true });
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    });
  });

  describe("Version, Environment & Build Metadata (Point 1.5)", () => {
    const originalEnv = { ...process.env };

    beforeEach(() => {
      process.env = { ...originalEnv };
      healthService.clearCache();
    });

    it("includes version, environment, and nodeVersion in health response", async () => {
      process.env.APP_VERSION = "2.5.0";
      process.env.NODE_ENV = "staging";

      const { response } = await healthService.checkHealth({ skipCache: true });

      expect(response.version).toBe("2.5.0");
      expect(response.environment).toBe("staging");
      expect(response.nodeVersion).toBe(process.version);
    });

    it("includes commitSha when GIT_COMMIT_SHA is set in process.env", async () => {
      process.env.GIT_COMMIT_SHA = "a1b2c3d4e5f6";

      const { response } = await healthService.checkHealth({ skipCache: true });

      expect(response.commitSha).toBe("a1b2c3d4e5f6");
    });
  });

  describe("Readiness Probe Mode (REL-03)", () => {
    it("returns 200 OK when PostgreSQL, Redis, BullMQ queues, and worker heartbeat are healthy", async () => {
      const { response, statusCode } = await healthService.checkHealth({
        readiness: true,
      });

      expect(statusCode).toBe(200);
      expect(response.status).toBe("ok");
      expect(response.db).toBe("ok");
      expect(response.redis).toBe("ok");
      expect(response.services.queues.status).toBe("healthy");
      expect(response.services.worker.status).toBe("healthy");
    });

    it("immediately returns 503 Service Unavailable when Redis ping fails (even after a cached /health 200)", async () => {
      // Warm standard /health cache with healthy response
      const standardHealthy = await healthService.checkHealth();
      expect(standardHealthy.statusCode).toBe(200);

      // Now Redis goes down
      (redis.ping as any).mockRejectedValueOnce(
        new Error("ECONNREFUSED 127.0.0.1:6379"),
      );

      const { response, statusCode } = await healthService.checkHealth({
        readiness: true,
      });

      expect(statusCode).toBe(503);
      expect(response.status).toBe("unhealthy");
      expect(response.redis).toBe("error");
      expect(response.services.redis.status).toBe("unhealthy");
      expect(response.services.queues.status).toBe("unhealthy");
    });

    it("returns 503 Service Unavailable when Redis client status is reconnecting/closed", async () => {
      (redis as any).status = "reconnecting";
      try {
        const { response, statusCode } = await healthService.checkHealth({
          readiness: true,
        });

        expect(statusCode).toBe(503);
        expect(response.status).toBe("unhealthy");
        expect(response.redis).toBe("error");
        expect(response.services.redis.status).toBe("unhealthy");
        expect(response.services.redis.message).toContain("reconnecting");
      } finally {
        delete (redis as any).status;
      }
    });

    it("returns 503 Service Unavailable when Redis returns unexpected ping response", async () => {
      (redis.ping as any).mockResolvedValueOnce("LOADING");

      const { response, statusCode } = await healthService.checkHealth({
        readiness: true,
      });

      expect(statusCode).toBe(503);
      expect(response.status).toBe("unhealthy");
      expect(response.redis).toBe("error");
      expect(response.services.redis.status).toBe("unhealthy");
    });

    it("returns 503 Service Unavailable when BullMQ queue Redis client is disconnected", async () => {
      (systemQueue as any).client = Promise.resolve({
        status: "reconnecting",
      });

      const { response, statusCode } = await healthService.checkHealth({
        readiness: true,
      });

      expect(statusCode).toBe(503);
      expect(response.status).toBe("unhealthy");
      expect(response.services.queues.status).toBe("unhealthy");
      expect(response.services.queues.message).toContain("reconnecting");
    });

    it("returns 503 Service Unavailable when BullMQ queue client ping fails", async () => {
      (notificationsQueue as any).client = Promise.resolve({
        status: "ready",
        ping: vi.fn().mockRejectedValueOnce(new Error("Queue socket closed")),
      });

      const { response, statusCode } = await healthService.checkHealth({
        readiness: true,
      });

      expect(statusCode).toBe(503);
      expect(response.status).toBe("unhealthy");
      expect(response.services.queues.status).toBe("unhealthy");
      expect(response.services.queues.message).toContain("Queue socket closed");
    });

    it("returns 200 Degraded (keeping API pod in LB rotation) when only worker heartbeat is missing or stale", async () => {
      (redis.get as any).mockResolvedValueOnce(
        JSON.stringify({
          timestamp: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
          pid: 1234,
          uptime: 100,
        }),
      );

      const { response, statusCode } = await healthService.checkHealth({
        readiness: true,
      });

      expect(statusCode).toBe(200);
      expect(response.status).toBe("degraded");
      expect(response.services.database.status).toBe("healthy");
      expect(response.services.redis.status).toBe("healthy");
      expect(response.services.queues.status).toBe("healthy");
      expect(response.services.worker.status).toBe("degraded");
      expect(response.services.worker.message).toContain("stale");
    });
  });
});
