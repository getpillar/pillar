import { Redis } from "ioredis";
import {
  redisConfig,
  getRedisClientOptions,
  attachRedisLogging,
  attachBullMQRedisLogging,
} from "@pillar/config";
import { logger } from "@/common/logger.js";

const redisUrl = redisConfig.url;
const redisOptions = getRedisClientOptions();

// Create a singleton Redis client for caching and general use
export const redis = new Redis(redisUrl, redisOptions);
attachRedisLogging(redis, logger, "Redis");

// A separate connection for BullMQ subscribers/workers
export const createRedisConnection = () => {
  const conn = new Redis(redisUrl, redisOptions);
  attachBullMQRedisLogging(conn, logger, "BullMQ Redis");
  return conn;
};
