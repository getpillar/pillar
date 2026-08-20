/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { cacheService } from "@/plugins/cache.plugin.js";
import { redis } from "@/common/redis.js";
import { logger } from "@/common/logger.js";

vi.mock("@/common/redis.js", () => {
  const mockPipeline = {
    set: vi.fn().mockReturnThis(),
    sadd: vi.fn().mockReturnThis(),
    expire: vi.fn().mockReturnThis(),
    del: vi.fn().mockReturnThis(),
    srem: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue([]),
  };

  return {
    redis: {
      get: vi.fn(),
      set: vi.fn(),
      del: vi.fn(),
      smembers: vi.fn(),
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

describe("Cache Plugin (Task L-1: Standardized Logging & Cache Operations)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    it("sets key with stringified payload, extracts tenantId, and tracks in set", async () => {
      const pipeline = redis.pipeline();
      const payload = { id: "task-1", title: "Excavation" };

      await cacheService.set("tasks:tenant-123:task-1", payload, 600);

      expect(pipeline.set).toHaveBeenCalledWith(
        "tasks:tenant-123:task-1",
        JSON.stringify(payload),
        "EX",
        600,
      );
      expect(pipeline.sadd).toHaveBeenCalledWith(
        "cache-keys:tenant-123",
        "tasks:tenant-123:task-1",
      );
      expect(pipeline.expire).toHaveBeenCalledWith(
        "cache-keys:tenant-123",
        86400,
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
    });

    it("logs structured warning when Redis pipeline throws an error", async () => {
      const pipeline = redis.pipeline();
      const pipelineError = new Error("Redis OOM command not allowed");
      vi.mocked(pipeline.exec).mockRejectedValue(pipelineError);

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
    it("returns early when no keys are tracked for tenant", async () => {
      vi.mocked(redis.smembers).mockResolvedValue([]);

      await cacheService.invalidateByTenantAndPattern(
        "tenant-empty",
        "projects:*",
      );
      expect(redis.pipeline).not.toHaveBeenCalled();
    });

    it("filters keys matching pattern and executes batch del and srem", async () => {
      const pipeline = redis.pipeline();
      vi.mocked(redis.smembers).mockResolvedValue([
        "projects:tenant-100:list:abc",
        "projects:tenant-100:detail:123",
        "budget:tenant-100:list:xyz",
      ]);

      await cacheService.invalidateByTenantAndPattern(
        "tenant-100",
        "projects:tenant-100:list:*",
      );

      expect(pipeline.del).toHaveBeenCalledWith("projects:tenant-100:list:abc");
      expect(pipeline.srem).toHaveBeenCalledWith(
        "cache-keys:tenant-100",
        "projects:tenant-100:list:abc",
      );
      expect(pipeline.exec).toHaveBeenCalled();
    });

    it("logs structured warning when smembers or pipeline throws", async () => {
      const smembersError = new Error("CLUSTERDOWN");
      vi.mocked(redis.smembers).mockRejectedValue(smembersError);

      await cacheService.invalidateByTenantAndPattern(
        "tenant-err",
        "pattern:*",
      );
      expect(logger.warn).toHaveBeenCalledWith(
        { tenantId: "tenant-err", pattern: "pattern:*", err: smembersError },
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
