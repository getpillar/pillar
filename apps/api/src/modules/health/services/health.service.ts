import { prisma } from "@pillar/database";
import { redis } from "@/common/redis.js";
import { systemQueue, notificationsQueue } from "@/common/queues.js";
import { logger } from "@/common/logger.js";
import { serverConfig, workerConfig } from "@pillar/config";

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

type HealthCheckMode = "standard" | "strict" | "readiness";

interface CachedHealth {
  response: HealthCheckResponse;
  statusCode: 200 | 503;
  expiresAt: number;
}

const cachedHealthByMode = new Map<HealthCheckMode, CachedHealth>();

const DISCONNECTED_REDIS_STATES = new Set(["reconnecting", "close", "end"]);

interface QueueRedisClientLike {
  status?: string;
  ping?: () => Promise<string>;
}

async function verifyQueueClientHealthy(
  client: unknown,
  queueLabel: string,
): Promise<void> {
  if (!client || typeof client !== "object") {
    throw new Error(`${queueLabel} queue client is not initialized`);
  }
  const typedClient = client as QueueRedisClientLike;
  if (
    typeof typedClient.status === "string" &&
    typedClient.status !== "ready" &&
    typedClient.status !== "connect"
  ) {
    throw new Error(
      `${queueLabel} queue Redis connection is ${typedClient.status}`,
    );
  }
  if (typeof typedClient.ping === "function") {
    const pong = await withTimeout(
      typedClient.ping(),
      PROBE_TIMEOUT_MS,
      `${queueLabel} queue ping timed out`,
    );
    if (pong !== "PONG") {
      throw new Error(`${queueLabel} queue unexpected ping response: ${pong}`);
    }
  }
}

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
    cachedHealthByMode.clear();
  },

  /**
   * Execute comprehensive diagnostic probes for database, Redis, queues, and worker.
   */
  checkHealth: async (options?: {
    skipCache?: boolean;
    strict?: boolean;
    readiness?: boolean;
  }): Promise<{ response: HealthCheckResponse; statusCode: 200 | 503 }> => {
    const now = Date.now();
    const isReadiness = Boolean(options?.readiness);
    const mode: HealthCheckMode = isReadiness
      ? "readiness"
      : options?.strict
        ? "strict"
        : "standard";

    // Readiness probes always execute live dependency checks so outages
    // (such as stopping Redis) immediately transition /health/ready to 503.
    const cached = cachedHealthByMode.get(mode);
    if (
      !isReadiness &&
      !options?.skipCache &&
      cached &&
      cached.expiresAt > now
    ) {
      return {
        response: cached.response,
        statusCode: cached.statusCode,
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
    const failedRedisState: ServiceHealthStatus["status"] = isReadiness
      ? "unhealthy"
      : "degraded";
    try {
      const currentRedisStatus = (redis as { status?: string }).status;
      if (
        typeof currentRedisStatus === "string" &&
        DISCONNECTED_REDIS_STATES.has(currentRedisStatus)
      ) {
        throw new Error(`Redis connection is ${currentRedisStatus}`);
      }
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
          status: failedRedisState,
          latencyMs: Date.now() - startRedis,
          message: `Unexpected Redis ping response: ${pong}`,
        };
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn({ err }, "[HealthCheck] Redis probe failed");
      redisStatus = {
        status: failedRedisState,
        latencyMs: Date.now() - startRedis,
        message,
      };
    }

    // 3. Queue Probe (BullMQ)
    let queuesStatus: ServiceHealthStatus;
    const failedQueueState: ServiceHealthStatus["status"] = isReadiness
      ? "unhealthy"
      : "degraded";
    if (redisStatus.status !== "healthy") {
      queuesStatus = {
        status: failedQueueState,
        message: "Redis dependency is unavailable for BullMQ queues",
      };
    } else {
      try {
        const [systemClient, notificationsClient] = await Promise.all([
          withTimeout(
            systemQueue.client,
            PROBE_TIMEOUT_MS,
            "System queue connection probe timed out",
          ),
          withTimeout(
            notificationsQueue.client,
            PROBE_TIMEOUT_MS,
            "Notifications queue connection probe timed out",
          ),
        ]);

        await Promise.all([
          verifyQueueClientHealthy(systemClient, "system"),
          verifyQueueClientHealthy(notificationsClient, "notifications"),
        ]);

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
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        logger.warn({ err }, "[HealthCheck] Queue probe failed");
        queuesStatus = {
          status: failedQueueState,
          message,
        };
      }
    }

    // 4. Background Worker Heartbeat Probe
    let workerStatus: ServiceHealthStatus;
    if (redisStatus.status !== "healthy") {
      workerStatus = {
        status: "degraded",
        message: "Cannot verify worker heartbeat while Redis is unavailable",
      };
    } else {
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
          const parsedTs = parsed.timestamp
            ? Date.parse(parsed.timestamp)
            : NaN;
          const maxAgeMs = workerConfig.heartbeatTtlSeconds * 1000;
          const isStale =
            Number.isFinite(parsedTs) && now - parsedTs > maxAgeMs;

          if (isStale) {
            workerStatus = {
              status: "degraded",
              message: "Background worker heartbeat is stale",
              details: {
                lastHeartbeat: parsed.timestamp,
                pid: parsed.pid,
                workerUptime: parsed.uptime,
                monitoredQueues: parsed.queues,
              },
            };
          } else {
            workerStatus = {
              status: "healthy",
              details: {
                lastHeartbeat: parsed.timestamp,
                pid: parsed.pid,
                workerUptime: parsed.uptime,
                monitoredQueues: parsed.queues,
              },
            };
          }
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
    }

    // Calculate overall status:
    // - Database failure always returns 503 Unhealthy.
    // - Readiness probes (/health/ready) also require Redis and BullMQ queues to be healthy;
    //   when Redis or queues fail, return 503 Unhealthy so load balancers drain traffic immediately.
    // - Missing/stale background worker heartbeat marks overall status "degraded" (200) so API pods
    //   stay in rotation during rolling worker restarts while surfacing degradation telemetry.
    let overallStatus: "ok" | "degraded" | "unhealthy" = "ok";
    let statusCode: 200 | 503 = 200;

    if (databaseStatus.status === "unhealthy") {
      overallStatus = "unhealthy";
      statusCode = 503;
    } else if (
      isReadiness &&
      (redisStatus.status !== "healthy" || queuesStatus.status !== "healthy")
    ) {
      overallStatus = "unhealthy";
      statusCode = 503;
    } else if (
      (isReadiness || options?.strict) &&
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

    if (!isReadiness) {
      cachedHealthByMode.set(mode, {
        response,
        statusCode,
        expiresAt: now + CACHE_TTL_MS,
      });
    }

    return { response, statusCode };
  },
};
