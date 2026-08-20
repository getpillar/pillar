import { Redis } from "ioredis";

import { redisConfig } from "@pillar/config";
import { logger } from "@/common/logger.js";

const redisUrl = redisConfig.url;

let hasLoggedConnectionError = false;

// Create a singleton Redis client for caching and general use
export const redis = new Redis(redisUrl, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
  retryStrategy(times) {
    // Exponential backoff capped at 5s to prevent console log floods
    return Math.min(times * 500, 5000);
  },
});

redis.on("error", (err: Error & { code?: string }) => {
  if (err.code === "ECONNREFUSED") {
    if (!hasLoggedConnectionError) {
      logger.warn(
        { redisUrl },
        "[Redis] Connection refused. Ensure Redis container is running. Retrying in background...",
      );
      hasLoggedConnectionError = true;
    }
  } else {
    logger.error({ err: err.message }, "[Redis] Client error");
  }
});

redis.on("connect", () => {
  hasLoggedConnectionError = false;
  logger.info("[Redis] Connected successfully.");
});

// A separate connection for BullMQ subscribers/workers
export const createRedisConnection = () => {
  const conn = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    retryStrategy(times) {
      return Math.min(times * 500, 5000);
    },
  });

  conn.on("error", (err: Error & { code?: string }) => {
    if (err.code !== "ECONNREFUSED") {
      logger.error({ err: err.message }, "[BullMQ Redis] Client error");
    }
  });

  return conn;
};
