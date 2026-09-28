import { Redis } from "ioredis";
import { redisConfig } from "@pillar/config";
import { logger } from "./logger.js";

const redisUrl = redisConfig.url;

let hasLoggedConnectionError = false;

export const redis = new Redis(redisUrl, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
  retryStrategy(times) {
    return Math.min(times * 500, 5000);
  },
});

redis.on("error", (err: Error & { code?: string }) => {
  if (err.code === "ECONNREFUSED") {
    if (!hasLoggedConnectionError) {
      logger.warn(
        { redisUrl },
        "[PillarAI Redis] Connection refused. Ensure Redis container is running. Retrying in background...",
      );
      hasLoggedConnectionError = true;
    }
  } else {
    logger.error({ err: err.message }, "[PillarAI Redis] Client error");
  }
});

redis.on("connect", () => {
  hasLoggedConnectionError = false;
  logger.info("[PillarAI Redis] Connected successfully.");
});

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
      logger.error(
        { err: err.message },
        "[PillarAI BullMQ Redis] Client error",
      );
    }
  });

  return conn;
};
