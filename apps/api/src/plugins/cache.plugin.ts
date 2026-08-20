import crypto from "node:crypto";
import fp from "fastify-plugin";
import { redis } from "@/common/redis.js";
import { logger } from "@/common/logger.js";

// Options for the cache plugin
export interface CachePluginOptions {
  ttl?: number; // Time to live in seconds
}

export const cacheService = {
  get: async <T = unknown>(key: string): Promise<T | null> => {
    try {
      const data = await redis.get(key);
      if (!data) return null;
      try {
        return JSON.parse(data) as T;
      } catch {
        return data as unknown as T;
      }
    } catch (error) {
      logger.warn({ key, err: error }, "Redis GET error");
      return null;
    }
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  set: async (key: string, value: any, ttlSeconds: number = 300) => {
    try {
      const stringValue =
        typeof value === "string" ? value : JSON.stringify(value);

      const pipeline = redis.pipeline();
      pipeline.set(key, stringValue, "EX", ttlSeconds);

      // Extract tenantId from the key (assuming prefix:tenantId:...)
      const parts = key.split(":");
      if (parts.length >= 2) {
        const tenantId = parts[1];
        const setKey = `cache-keys:${tenantId}`;
        pipeline.sadd(setKey, key);
        // Expire the set itself after 24h to prevent indefinite growth if keys are not invalidated
        pipeline.expire(setKey, 86400);
      }

      await pipeline.exec();
    } catch (error) {
      logger.warn({ key, err: error }, "Redis SET error");
    }
  },
  del: async (key: string) => {
    try {
      await redis.del(key);
    } catch (error) {
      logger.warn({ key, err: error }, "Redis DEL error");
    }
  },
  invalidateByTenantAndPattern: async (tenantId: string, pattern: string) => {
    try {
      const setKey = `cache-keys:${tenantId}`;
      const keys = await redis.smembers(setKey);

      if (keys.length === 0) return;

      // Convert redis wildcard pattern to regex
      // e.g. *project*:tenant:list:* -> ^.*project.*:tenant:list:.*$
      const regexStr = pattern.replace(/\*/g, ".*");
      // eslint-disable-next-line security/detect-non-literal-regexp
      const regex = new RegExp(`^${regexStr}$`);

      const keysToDelete = keys.filter((k) => regex.test(k));

      if (keysToDelete.length > 0) {
        const pipeline = redis.pipeline();
        pipeline.del(...keysToDelete);
        pipeline.srem(setKey, ...keysToDelete);
        await pipeline.exec();
      }
    } catch (error) {
      logger.warn(
        { tenantId, pattern, err: error },
        "Redis invalidateByTenantAndPattern error",
      );
    }
  },
  generateListCacheKey: (
    prefix: string,
    tenantId: string,
    params: Record<string, unknown> = {},
  ) => {
    // Sort keys to ensure deterministic hashing regardless of query param order
    const sortedParams = Object.keys(params)
      .sort()
      .reduce(
        (acc, key) => {
          // eslint-disable-next-line security/detect-object-injection
          if (params[key] !== undefined && params[key] !== null) {
            // eslint-disable-next-line security/detect-object-injection
            acc[key] = params[key];
          }
          return acc;
        },
        {} as Record<string, unknown>,
      );

    const paramString = JSON.stringify(sortedParams);
    const hash = crypto.createHash("md5").update(paramString).digest("hex");
    return `${prefix}:${tenantId}:list:${hash}`;
  },
};

export const cachePlugin = fp(async (fastify, _opts: CachePluginOptions) => {
  fastify.decorate("cache", cacheService);
});

declare module "fastify" {
  interface FastifyInstance {
    cache: {
      get: <T = unknown>(key: string) => Promise<T | null>;
      set: <T = unknown>(
        key: string,
        value: T,
        ttlSeconds?: number,
      ) => Promise<void>;
      del: (key: string) => Promise<void>;
      invalidateByTenantAndPattern: (
        tenantId: string,
        pattern: string,
      ) => Promise<void>;
      generateListCacheKey: (
        prefix: string,
        tenantId: string,
        params?: Record<string, unknown>,
      ) => string;
    };
  }
}
