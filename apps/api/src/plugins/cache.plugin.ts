import crypto from "node:crypto";
import fp from "fastify-plugin";
import { redis } from "@/common/redis.js";
import { logger } from "@/common/logger.js";

// Options for the cache plugin
export interface CachePluginOptions {
  ttl?: number; // Time to live in seconds
}

export const CACHE_SET_TTL_SECONDS = 86400; // 24 hours
export const SCAN_BATCH_SIZE = 250;

/**
 * Extracts the model/namespace prefix from a cache key.
 * Standard list/detail format: "projects:tenant-123:list:abc" -> "projects"
 * Tenant dashboard format: "tenant:tenant-123:project:1:dashboard" -> "project"
 */
export function extractNamespaceFromKey(parts: string[]): string {
  if (parts[0] === "tenant" && parts.length > 2 && parts[2]) {
    return parts[2].toLowerCase();
  }
  return (parts[0] || "").toLowerCase();
}

export function getTenantPartitionSetKey(
  tenantId: string,
  namespace: string,
): string {
  return `cache-keys:${tenantId}:${namespace}`;
}

export function getTenantNamespacesSetKey(tenantId: string): string {
  return `cache-namespaces:${tenantId}`;
}

export function getLegacyTenantSetKey(tenantId: string): string {
  return `cache-keys:${tenantId}`;
}

/**
 * Scans a Redis set using cursor-based SSCAN with pattern matching,
 * deleting matching keys and updating set membership in batches.
 */
async function scanAndInvalidateSet(
  setKey: string,
  globPattern: string,
  regex: RegExp,
  tenantId: string,
  namespace?: string,
): Promise<void> {
  // If redis.sscan is available (standard ioredis in production), stream with SSCAN
  if (typeof redis.sscan === "function") {
    let cursor = "0";

    do {
      // Use Redis native MATCH to filter server-side
      const [nextCursor, members] = await redis.sscan(
        setKey,
        cursor,
        "MATCH",
        globPattern,
        "COUNT",
        SCAN_BATCH_SIZE,
      );

      cursor = nextCursor;

      // Filter with regex for absolute precision
      const matchingKeys = members.filter((k) => regex.test(k));

      if (matchingKeys.length > 0) {
        const pipeline = redis.pipeline();
        pipeline.del(...matchingKeys);
        pipeline.srem(setKey, ...matchingKeys);
        await pipeline.exec();
      }
    } while (cursor !== "0");

    // Clean up empty partition set to eliminate ghost sets
    if (namespace && typeof redis.scard === "function") {
      const remaining = await redis.scard(setKey);
      if (remaining === 0) {
        const cleanupPipeline = redis.pipeline();
        cleanupPipeline.del(setKey);
        cleanupPipeline.srem(getTenantNamespacesSetKey(tenantId), namespace);
        await cleanupPipeline.exec();
      }
    }
  } else if (typeof redis.smembers === "function") {
    // Graceful fallback for test mocks or environments where sscan is not mocked
    const keys = await redis.smembers(setKey);
    if (!keys || keys.length === 0) return;

    const keysToDelete = keys.filter((k) => regex.test(k));
    if (keysToDelete.length > 0) {
      const pipeline = redis.pipeline();
      pipeline.del(...keysToDelete);
      pipeline.srem(setKey, ...keysToDelete);
      await pipeline.exec();
    }
  }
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
      if (parts.length >= 2 && parts[1]) {
        const tenantId = parts[1];
        const namespace = extractNamespaceFromKey(parts);
        const partitionSetKey = getTenantPartitionSetKey(tenantId, namespace);
        const namespacesSetKey = getTenantNamespacesSetKey(tenantId);

        pipeline.sadd(partitionSetKey, key);
        pipeline.expire(partitionSetKey, CACHE_SET_TTL_SECONDS);

        pipeline.sadd(namespacesSetKey, namespace);
        pipeline.expire(namespacesSetKey, CACHE_SET_TTL_SECONDS);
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
      // 1. Convert redis wildcard pattern to regex for strict client-side validation
      const regexStr = pattern.replace(/\*/g, ".*");
      // eslint-disable-next-line security/detect-non-literal-regexp
      const regex = new RegExp(`^${regexStr}$`);

      // 2. Determine target namespaces:
      const patternParts = pattern.split(":");
      const firstPart = patternParts[0] || "";

      let targetNamespaces: string[] = [];

      // If the first part does not contain a wildcard '*', target that namespace partition directly
      if (firstPart && !firstPart.includes("*") && firstPart !== "tenant") {
        targetNamespaces = [firstPart.toLowerCase()];
      } else if (
        firstPart === "tenant" &&
        patternParts.length > 2 &&
        patternParts[2] &&
        !patternParts[2].includes("*")
      ) {
        targetNamespaces = [patternParts[2].toLowerCase()];
      } else {
        // Pattern contains wildcards in namespace position (e.g. "*task*:tenant-123:*", "*analytics*:*", "*:*dashboard*")
        const namespacesSetKey = getTenantNamespacesSetKey(tenantId);
        const activeNamespaces: string[] =
          typeof redis.smembers === "function"
            ? await redis.smembers(namespacesSetKey)
            : [];

        if (activeNamespaces.length > 0) {
          if (firstPart.includes("*") && firstPart !== "*") {
            const prefixRegexStr = firstPart.replace(/\*/g, ".*");
            // eslint-disable-next-line security/detect-non-literal-regexp
            const prefixRegex = new RegExp(`^${prefixRegexStr}$`, "i");
            targetNamespaces = activeNamespaces.filter((ns) =>
              prefixRegex.test(ns),
            );
          } else {
            // E.g. "*:*dashboard*" or "*" - evaluate all active namespaces
            targetNamespaces = activeNamespaces;
          }
        }
      }

      // Collect target partition sets
      const setsToScan: { key: string; namespace?: string }[] =
        targetNamespaces.map((ns) => ({
          key: getTenantPartitionSetKey(tenantId, ns),
          namespace: ns,
        }));

      // Also check legacy monolithic set for backward compatibility & zero-downtime rollout if it exists
      const legacySetKey = getLegacyTenantSetKey(tenantId);
      const legacyExists =
        typeof redis.exists === "function"
          ? (await redis.exists(legacySetKey)) === 1
          : false;

      if (legacyExists) {
        setsToScan.push({ key: legacySetKey });
      }

      // 3. Scan and invalidate matching keys from each target set
      for (const { key: setKey, namespace } of setsToScan) {
        await scanAndInvalidateSet(setKey, pattern, regex, tenantId, namespace);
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
