import { Redis } from "ioredis";

import { redisConfig } from "@pillar/config";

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
      console.warn(
        "[Redis] Connection refused at " +
          redisUrl +
          ". Ensure Redis container is running (`docker compose up -d redis`). Retrying in background...",
      );
      hasLoggedConnectionError = true;
    }
  } else {
    console.error("[Redis] Error:", err.message);
  }
});

redis.on("connect", () => {
  hasLoggedConnectionError = false;
  console.log("[Redis] Connected successfully.");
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
      console.error("[BullMQ Redis] Error:", err.message);
    }
  });

  return conn;
};
