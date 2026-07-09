import { Redis } from "ioredis";

import { redisConfig } from "@pillar/config";

const redisUrl = redisConfig.url;

// Create a singleton Redis client for caching and general use
export const redis = new Redis(redisUrl, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

// A separate connection is recommended for BullMQ subscribers/workers
export const createRedisConnection = () => {
  return new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });
};
