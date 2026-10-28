import { prisma } from "@pillar/database";
import { redis } from "@/common/redis.js";
import { systemQueue, notificationsQueue } from "@/common/queues.js";
import { logger } from "@/common/logger.js";
import { serverConfig } from "@pillar/config";

export interface ServiceHealthStatus {
  status: "healthy" | "degraded" | "unhealthy";
  latencyMs?: number;
  message?: string;
  details?: Record<string, unknown>;
}

export interface HealthCheckResponse {
  status: "ok" | "degraded" | "unhealthy";
  timestamp: string;
  uptime: number;
  version: string;
  environment: string;
  nodeVersion: string;
  commitSha?: string;
  db: "ok" | "error";
  redis: "ok" | "error";
  services: {
    database: ServiceHealthStatus;
    redis: ServiceHealthStatus;
    queues: ServiceHealthStatus;
    worker: ServiceHealthStatus;
  };
}

const PROBE_TIMEOUT_MS = 2000;
const CACHE_TTL_MS = 1000;

interface CachedHealth {
  response: HealthCheckResponse;
  statusCode: 200 | 503;
  expiresAt: number;
}

let cachedHealth: CachedHealth | null = null;

/**
 * Race a promise against a timeout to ensure health checks never hang.
 */
async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  errorMessage: string,
): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(errorMessage)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timer!);
  }
}

export const healthService = {
  /**
   * Reset in-memory cached health check result (useful for testing).
   */
  clearCache: () => {
    cachedHealth = null;
  },

  /**
   * Execute comprehensive diagnostic probes for database, Redis, queues, and worker.
   */
  checkHealth: async (options?: {
    skipCache?: boolean;
    strict?: boolean;
  }): Promise<{ response: HealthCheckResponse; statusCode: 200 | 503 }> => {
    const now = Date.now();

    if (!options?.skipCache && cachedHealth && cachedHealth.expiresAt > now) {
      return {
        response: cachedHealth.response,
        statusCode: cachedHealth.statusCode,
      };
    }

    // 1. Database Probe (PostgreSQL)
    let databaseStatus: ServiceHealthStatus;
    const startDb = Date.now();
    try {
      await withTimeout(
        prisma.$queryRaw`SELECT 1`,
        PROBE_TIMEOUT_MS,
        "Database probe timed out",
      );
      databaseStatus = {
        status: "healthy",
        latencyMs: Date.now() - startDb,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn({ err }, "[HealthCheck] PostgreSQL probe failed");
      databaseStatus = {
        status: "unhealthy",
        latencyMs: Date.now() - startDb,
        message,
      };
    }

    // 2. Redis Probe
    let redisStatus: ServiceHealthStatus;
    const startRedis = Date.now();
    try {
      const pong = await withTimeout(
        redis.ping(),
        PROBE_TIMEOUT_MS,
        "Redis probe timed out",
      );
      if (pong === "PONG") {
        redisStatus = {
          status: "healthy",
          latencyMs: Date.now() - startRedis,
        };
      } else {
        redisStatus = {
          status: "degraded",
          latencyMs: Date.now() - startRedis,
          message: `Unexpected Redis ping response: ${pong}`,
        };
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn({ err }, "[HealthCheck] Redis probe failed");
      redisStatus = {
        status: "degraded",
        latencyMs: Date.now() - startRedis,
        message,
      };
    }

    // 3. Queue Probe (BullMQ)
    let queuesStatus: ServiceHealthStatus;
    try {
      // Check that queues are initialized and their client connections are healthy
      const systemClient = await withTimeout(
        systemQueue.client,
        PROBE_TIMEOUT_MS,
        "System queue connection probe timed out",
      );
      const notificationsClient = await withTimeout(
        notificationsQueue.client,
        PROBE_TIMEOUT_MS,
        "Notifications queue connection probe timed out",
      );

      if (systemClient && notificationsClient) {
        queuesStatus = {
          status: "healthy",
          details: {
            activeQueues: [
              "notifications",
              "reports",
              "bulk-imports",
              "analytics",
              "system",
            ],
          },
        };
      } else {
        queuesStatus = {
          status: "degraded",
          message: "One or more BullMQ queues are not connected",
        };
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn({ err }, "[HealthCheck] Queue probe failed");
      queuesStatus = {
        status: "degraded",
        message,
      };
    }

    // 4. Background Worker Heartbeat Probe
    let workerStatus: ServiceHealthStatus;
    try {
      const heartbeatData = await withTimeout(
        redis.get("worker:heartbeat"),
        PROBE_TIMEOUT_MS,
        "Worker heartbeat lookup timed out",
      );

      if (heartbeatData) {
        const parsed = JSON.parse(heartbeatData) as {
          timestamp?: string;
          pid?: number;
          uptime?: number;
          queues?: string[];
        };
        workerStatus = {
          status: "healthy",
          details: {
            lastHeartbeat: parsed.timestamp,
            pid: parsed.pid,
            workerUptime: parsed.uptime,
            monitoredQueues: parsed.queues,
          },
        };
      } else {
        workerStatus = {
          status: "degraded",
          message: "No active worker heartbeat found in Redis",
        };
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn({ err }, "[HealthCheck] Worker heartbeat probe failed");
      workerStatus = {
        status: "degraded",
        message,
      };
    }

    // Calculate overall status
    // Database is the core critical dependency for serving API traffic.
    // If database is unhealthy, return 503 Unhealthy.
    // If database is healthy:
    //   - In strict mode (options?.strict): if any auxiliary dependency (redis, queues, worker) is degraded, return 200 Degraded.
    //   - In standard mode: return 200 OK (ensuring full compatibility with CI/Docker health checks where Redis/workers may not run).
    let overallStatus: "ok" | "degraded" | "unhealthy" = "ok";
    let statusCode: 200 | 503 = 200;

    if (databaseStatus.status === "unhealthy") {
      overallStatus = "unhealthy";
      statusCode = 503;
    } else if (
      options?.strict &&
      (redisStatus.status !== "healthy" ||
        workerStatus.status !== "healthy" ||
        queuesStatus.status !== "healthy")
    ) {
      overallStatus = "degraded";
      statusCode = 200;
    } else {
      overallStatus = "ok";
      statusCode = 200;
    }

    const response: HealthCheckResponse = {
      status: overallStatus,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      version:
        process.env.APP_VERSION || process.env.npm_package_version || "0.0.1",
      environment:
        process.env.NODE_ENV || serverConfig.nodeEnv || "development",
      nodeVersion: process.version,
      ...(process.env.GIT_COMMIT_SHA || process.env.COMMIT_SHA
        ? {
            commitSha: process.env.GIT_COMMIT_SHA || process.env.COMMIT_SHA,
          }
        : {}),
      db: databaseStatus.status === "healthy" ? "ok" : "error",
      redis: redisStatus.status === "healthy" ? "ok" : "error",
      services: {
        database: databaseStatus,
        redis: redisStatus,
        queues: queuesStatus,
        worker: workerStatus,
      },
    };

    cachedHealth = {
      response,
      statusCode,
      expiresAt: now + CACHE_TTL_MS,
    };

    return { response, statusCode };
  },
};
