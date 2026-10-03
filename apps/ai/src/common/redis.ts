import { Redis } from "ioredis";
import {
  redisConfig,
  getRedisClientOptions,
  attachRedisLogging,
  attachBullMQRedisLogging,
} from "@pillar/config";
import { logger } from "./logger.js";

const redisUrl = redisConfig.url;
const redisOptions = getRedisClientOptions();

export const redis = new Redis(redisUrl, redisOptions);
attachRedisLogging(redis, logger, "PillarAI Redis");

export const createRedisConnection = () => {
  const conn = new Redis(redisUrl, redisOptions);
  attachBullMQRedisLogging(conn, logger, "PillarAI BullMQ Redis");
  return conn;
};
