/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  cacheService,
  extractNamespaceFromKey,
  getTenantPartitionSetKey,
  getTenantNamespacesSetKey,
  getLegacyTenantSetKey,
  CACHE_SET_TTL_SECONDS,
} from "@/plugins/cache.plugin.js";
import { redis } from "@/common/redis.js";
import { logger } from "@/common/logger.js";

const { mockPipeline } = vi.hoisted(() => {
  return {
    mockPipeline: {
      set: vi.fn().mockReturnThis(),
      sadd: vi.fn().mockReturnThis(),
      expire: vi.fn().mockReturnThis(),
      del: vi.fn().mockReturnThis(),
      srem: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValue([]),
    },
  };
});

vi.mock("@/common/redis.js", () => {
  return {
    redis: {
      get: vi.fn(),
      set: vi.fn(),
      del: vi.fn(),
      exists: vi.fn().mockResolvedValue(0),
      smembers: vi.fn(),
      sscan: vi.fn(),
      scard: vi.fn(),
      pipeline: vi.fn().mockReturnValue(mockPipeline),
    },
  };
});

vi.mock("@/common/logger.js", () => {
  return {
    logger: {
      warn: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
    },
  };
});

describe("Cache Plugin (MT-1: Model-Partitioned Sets & SSCAN Streaming)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPipeline.exec.mockResolvedValue([]);
    mockPipeline.set.mockReturnThis();
    mockPipeline.sadd.mockReturnThis();
    mockPipeline.expire.mockReturnThis();
    mockPipeline.del.mockReturnThis();
    mockPipeline.srem.mockReturnThis();
    vi.mocked(redis.exists).mockResolvedValue(0);
  });

  describe("Helper Functions", () => {
    it("extractNamespaceFromKey correctly extracts namespace across key conventions", () => {
      expect(extractNamespaceFromKey(["projects", "t1", "list", "abc"])).toBe(
        "projects",
      );
      expect(extractNamespaceFromKey(["Tasks", "t1", "detail", "xyz"])).toBe(
        "tasks",
      );
      expect(
        extractNamespaceFromKey(["tenant", "t1", "project", "p1", "dashboard"]),
      ).toBe("project");
      expect(extractNamespaceFromKey(["analytics", "t1", "summary"])).toBe(
        "analytics",
      );
      expect(extractNamespaceFromKey(["search", "t1", "list", "query"])).toBe(
        "search",
      );
      expect(extractNamespaceFromKey(["single"])).toBe("single");
    });

    it("generates correct tenant-isolated Redis set keys", () => {
      expect(getTenantPartitionSetKey("t1", "projects")).toBe(
        "cache-keys:t1:projects",
      );
      expect(getTenantNamespacesSetKey("t1")).toBe("cache-namespaces:t1");
      expect(getLegacyTenantSetKey("t1")).toBe("cache-keys:t1");
    });
  });

  describe("get", () => {
    it("returns parsed JSON when key exists and contains valid JSON", async () => {
      const data = { id: "proj-1", name: "Project Alpha" };
      vi.mocked(redis.get).mockResolvedValue(JSON.stringify(data));

      const result = await cacheService.get("projects:t1:proj-1");
      expect(result).toEqual(data);
      expect(redis.get).toHaveBeenCalledWith("projects:t1:proj-1");
    });

    it("returns raw string when key contains non-JSON string", async () => {
      vi.mocked(redis.get).mockResolvedValue("plain-string-value");

      const result = await cacheService.get("token:key");
      expect(result).toBe("plain-string-value");
    });

    it("returns null when key does not exist", async () => {
      vi.mocked(redis.get).mockResolvedValue(null);

      const result = await cacheService.get("missing:key");
      expect(result).toBeNull();
    });

    it("logs structured warning and returns null when Redis throws an error", async () => {
      const dbError = new Error("Redis read timeout");
      vi.mocked(redis.get).mockRejectedValue(dbError);

      const result = await cacheService.get("error:key");
      expect(result).toBeNull();
      expect(logger.warn).toHaveBeenCalledWith(
        { key: "error:key", err: dbError },
        "Redis GET error",
      );
    });
  });

  describe("set", () => {
    it("sets key, extracts tenantId and namespace, and tracks in partitioned sets", async () => {
      const pipeline = redis.pipeline();
      const payload = { id: "task-1", title: "Excavation" };

      await cacheService.set("tasks:tenant-123:task-1", payload, 600);

      expect(pipeline.set).toHaveBeenCalledWith(
        "tasks:tenant-123:task-1",
        JSON.stringify(payload),
        "EX",
        600,
      );
      // Partition set
      expect(pipeline.sadd).toHaveBeenCalledWith(
        "cache-keys:tenant-123:tasks",
        "tasks:tenant-123:task-1",
      );
      expect(pipeline.expire).toHaveBeenCalledWith(
        "cache-keys:tenant-123:tasks",
        CACHE_SET_TTL_SECONDS,
      );
      // Namespaces tracking set
      expect(pipeline.sadd).toHaveBeenCalledWith(
        "cache-namespaces:tenant-123",
        "tasks",
      );
      expect(pipeline.expire).toHaveBeenCalledWith(
        "cache-namespaces:tenant-123",
        CACHE_SET_TTL_SECONDS,
      );
      expect(pipeline.exec).toHaveBeenCalled();
    });

    it("sets raw string when value is a string", async () => {
      const pipeline = redis.pipeline();

      await cacheService.set("keys:tenant-1:key-1", "simple-string", 300);

      expect(pipeline.set).toHaveBeenCalledWith(
        "keys:tenant-1:key-1",
        "simple-string",
        "EX",
        300,
      );
      expect(pipeline.sadd).toHaveBeenCalledWith(
        "cache-keys:tenant-1:keys",
        "keys:tenant-1:key-1",
      );
    });

    it("logs structured warning when Redis pipeline throws an error", async () => {
      const pipeline = redis.pipeline();
      const pipelineError = new Error("Redis OOM command not allowed");
      vi.mocked(pipeline.exec).mockRejectedValueOnce(pipelineError);

      await cacheService.set("tasks:t1:1", { a: 1 });

      expect(logger.warn).toHaveBeenCalledWith(
        { key: "tasks:t1:1", err: pipelineError },
        "Redis SET error",
      );
    });
  });

  describe("del", () => {
    it("calls redis.del with key", async () => {
      vi.mocked(redis.del).mockResolvedValue(1);

      await cacheService.del("projects:t1:123");
      expect(redis.del).toHaveBeenCalledWith("projects:t1:123");
    });

    it("logs structured warning when redis.del throws", async () => {
      const delError = new Error("Connection closed");
      vi.mocked(redis.del).mockRejectedValue(delError);

      await cacheService.del("projects:t1:123");
      expect(logger.warn).toHaveBeenCalledWith(
        { key: "projects:t1:123", err: delError },
        "Redis DEL error",
      );
    });
  });

  describe("invalidateByTenantAndPattern", () => {
    it("uses cursor-based SSCAN to stream and delete matching keys from partition", async () => {
      const pipeline = redis.pipeline();

      // Return two pages of SSCAN results: cursor "1" then cursor "0"
      vi.mocked(redis.sscan)
        .mockResolvedValueOnce([
          "1",
          ["projects:tenant-100:list:abc", "projects:tenant-100:detail:123"],
        ])
        .mockResolvedValueOnce(["0", ["projects:tenant-100:list:def"]]);
      // scard indicates 0 remaining after deletion -> triggers cleanup
      vi.mocked(redis.scard).mockResolvedValue(0);

      await cacheService.invalidateByTenantAndPattern(
        "tenant-100",
        "projects:tenant-100:list:*",
      );

      // Verify SSCAN was called with partition set and MATCH pattern
      expect(redis.sscan).toHaveBeenCalledWith(
        "cache-keys:tenant-100:projects",
        "0",
        "MATCH",
        "projects:tenant-100:list:*",
        "COUNT",
        250,
      );

      // Verify batch deletions across iterations
      expect(pipeline.del).toHaveBeenCalledWith("projects:tenant-100:list:abc");
      expect(pipeline.srem).toHaveBeenCalledWith(
        "cache-keys:tenant-100:projects",
        "projects:tenant-100:list:abc",
      );
      expect(pipeline.del).toHaveBeenCalledWith("projects:tenant-100:list:def");
      expect(pipeline.srem).toHaveBeenCalledWith(
        "cache-keys:tenant-100:projects",
        "projects:tenant-100:list:def",
      );

      // Verify partition set cleanup when scard returns 0
      expect(pipeline.del).toHaveBeenCalledWith(
        "cache-keys:tenant-100:projects",
      );
      expect(pipeline.srem).toHaveBeenCalledWith(
        "cache-namespaces:tenant-100",
        "projects",
      );
      expect(pipeline.exec).toHaveBeenCalled();
    });

    it("resolves active namespaces when wildcard pattern is provided", async () => {
      vi.mocked(redis.smembers).mockResolvedValue([
        "tasks",
        "projects",
        "analytics",
      ]);
      vi.mocked(redis.sscan).mockResolvedValue(["0", []]);

      await cacheService.invalidateByTenantAndPattern(
        "tenant-100",
        "*task*:tenant-100:list:*",
      );

      // Should check active namespaces
      expect(redis.smembers).toHaveBeenCalledWith(
        "cache-namespaces:tenant-100",
      );
      // Should scan tasks partition (matched *task*)
      expect(redis.sscan).toHaveBeenCalledWith(
        "cache-keys:tenant-100:tasks",
        "0",
        "MATCH",
        "*task*:tenant-100:list:*",
        "COUNT",
        250,
      );
      // Should NOT scan projects or analytics partitions
      expect(redis.sscan).not.toHaveBeenCalledWith(
        "cache-keys:tenant-100:projects",
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.anything(),
      );
    });

    it("scans legacy set if it exists in Redis for backward compatibility", async () => {
      const pipeline = redis.pipeline();
      vi.mocked(redis.exists).mockResolvedValue(1);
      vi.mocked(redis.sscan)
        .mockResolvedValueOnce(["0", []]) // partitioned set
        .mockResolvedValueOnce(["0", ["projects:tenant-100:list:legacy"]]); // legacy set

      await cacheService.invalidateByTenantAndPattern(
        "tenant-100",
        "projects:tenant-100:list:*",
      );

      expect(redis.exists).toHaveBeenCalledWith("cache-keys:tenant-100");
      expect(redis.sscan).toHaveBeenCalledWith(
        "cache-keys:tenant-100",
        "0",
        "MATCH",
        "projects:tenant-100:list:*",
        "COUNT",
        250,
      );
      expect(pipeline.del).toHaveBeenCalledWith(
        "projects:tenant-100:list:legacy",
      );
    });

    it("falls back to smembers if redis.sscan is not available", async () => {
      const pipeline = redis.pipeline();
      // Temporarily simulate environment without sscan
      const originalSscan = redis.sscan;
      (redis as any).sscan = undefined;

      vi.mocked(redis.smembers).mockResolvedValue([
        "projects:tenant-200:list:1",
        "projects:tenant-200:detail:2",
      ]);

      await cacheService.invalidateByTenantAndPattern(
        "tenant-200",
        "projects:tenant-200:list:*",
      );

      expect(pipeline.del).toHaveBeenCalledWith("projects:tenant-200:list:1");
      expect(pipeline.srem).toHaveBeenCalledWith(
        "cache-keys:tenant-200:projects",
        "projects:tenant-200:list:1",
      );

      (redis as any).sscan = originalSscan;
    });

    it("logs structured warning when Redis throws during invalidation", async () => {
      const scanError = new Error("CLUSTERDOWN Redis is unavailable");
      vi.mocked(redis.sscan).mockRejectedValue(scanError);

      await cacheService.invalidateByTenantAndPattern(
        "tenant-err",
        "projects:*",
      );

      expect(logger.warn).toHaveBeenCalledWith(
        { tenantId: "tenant-err", pattern: "projects:*", err: scanError },
        "Redis invalidateByTenantAndPattern error",
      );
    });
  });

  describe("generateListCacheKey", () => {
    it("generates deterministic hash regardless of query parameter order", () => {
      const key1 = cacheService.generateListCacheKey("projects", "t1", {
        page: 1,
        limit: 10,
        status: "active",
      });

      const key2 = cacheService.generateListCacheKey("projects", "t1", {
        status: "active",
        limit: 10,
        page: 1,
      });

      expect(key1).toBe(key2);
      expect(key1).toMatch(/^projects:t1:list:[a-f0-9]{32}$/);
    });

    it("excludes undefined and null parameters from cache key computation", () => {
      const key1 = cacheService.generateListCacheKey("projects", "t1", {
        page: 1,
        search: undefined,
        status: null,
      });

      const key2 = cacheService.generateListCacheKey("projects", "t1", {
        page: 1,
      });

      expect(key1).toBe(key2);
    });
  });
});
