import fp from "fastify-plugin";
import { redis } from "../common/redis.js";

// Options for the cache plugin
export interface CachePluginOptions {
  ttl?: number; // Time to live in seconds
}

import crypto from "node:crypto";

export const cachePlugin = fp(async (fastify, opts: CachePluginOptions) => {
  const defaultTTL = opts.ttl || 60 * 5; // Default 5 minutes

  fastify.decorate("cache", {
    get: async (key: string) => {
      try {
        const data = await redis.get(key);
        if (!data) return null;
        try {
          return JSON.parse(data);
        } catch {
          return data;
        }
      } catch (error) {
        fastify.log.warn(`Redis GET error for key ${key}: ${error}`);
        return null;
      }
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    set: async (key: string, value: any, ttlSeconds: number = defaultTTL) => {
      try {
        const stringValue =
          typeof value === "string" ? value : JSON.stringify(value);
        await redis.set(key, stringValue, "EX", ttlSeconds);
      } catch (error) {
        fastify.log.warn(`Redis SET error for key ${key}: ${error}`);
      }
    },
    del: async (key: string) => {
      try {
        await redis.del(key);
      } catch (error) {
        fastify.log.warn(`Redis DEL error for key ${key}: ${error}`);
      }
    },
    invalidateByPattern: async (pattern: string) => {
      try {
        const stream = redis.scanStream({ match: pattern, count: 100 });
        const pipeline = redis.pipeline();
        let count = 0;
        for await (const keys of stream) {
          for (const key of keys as string[]) {
            pipeline.unlink(key);
            count++;
          }
        }
        if (count > 0) await pipeline.exec();
      } catch (error) {
        fastify.log.warn(
          `Redis invalidateByPattern error for pattern ${pattern}: ${error}`,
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
  });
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
      invalidateByPattern: (pattern: string) => Promise<void>;
      generateListCacheKey: (
        prefix: string,
        tenantId: string,
        params?: Record<string, unknown>,
      ) => string;
    };
  }
}
