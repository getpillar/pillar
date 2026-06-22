import fp from "fastify-plugin";
import { redis } from "../common/redis.js";

// Options for the cache plugin
export interface CachePluginOptions {
  ttl?: number; // Time to live in seconds
}

export const cachePlugin = fp(async (fastify, opts: CachePluginOptions) => {
  const defaultTTL = opts.ttl || 60 * 5; // Default 5 minutes

  fastify.decorate("cache", {
    get: async (key: string) => {
      const data = await redis.get(key);
      if (!data) return null;
      try {
        return JSON.parse(data);
      } catch {
        return data;
      }
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    set: async (key: string, value: any, ttlSeconds: number = defaultTTL) => {
      const stringValue =
        typeof value === "string" ? value : JSON.stringify(value);
      await redis.set(key, stringValue, "EX", ttlSeconds);
    },
    del: async (key: string) => {
      await redis.del(key);
    },
    invalidateByPattern: async (pattern: string) => {
      const keys = await redis.keys(pattern);
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    },
  });
});

declare module "fastify" {
  interface FastifyInstance {
    cache: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      get: (key: string) => Promise<any>;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      set: (key: string, value: any, ttlSeconds?: number) => Promise<void>;
      del: (key: string) => Promise<void>;
      invalidateByPattern: (pattern: string) => Promise<void>;
    };
  }
}
