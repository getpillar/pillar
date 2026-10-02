import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getTenantConcurrencyKey,
  acquireTenantConcurrency,
  releaseTenantConcurrency,
  setRedisReadyForTesting,
  clearTenantConcurrencyForTesting,
} from "../common/tenant-concurrency.js";
import { redis } from "../common/redis.js";

describe("Per-Tenant Concurrency Control Unit Tests (Task 8)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearTenantConcurrencyForTesting();
  });

  it("should generate correct Redis key for tenant concurrency", () => {
    const key = getTenantConcurrencyKey("tenant_123");
    expect(key).toBe("pillar-ai:tenant-concurrency:tenant_123");
  });

  it("should allow unscoped jobs with empty tenantId without Redis lookup", async () => {
    const acquired = await acquireTenantConcurrency("");
    expect(acquired).toBe(true);
  });

  it("should acquire tenant concurrency when under max limit", async () => {
    setRedisReadyForTesting(true);
    vi.spyOn(redis, "incr").mockResolvedValue(1);
    vi.spyOn(redis, "expire").mockResolvedValue(1);

    const acquired = await acquireTenantConcurrency("tenant_abc");

    expect(acquired).toBe(true);
    expect(redis.incr).toHaveBeenCalledWith(
      "pillar-ai:tenant-concurrency:tenant_abc",
    );
    expect(redis.expire).toHaveBeenCalledWith(
      "pillar-ai:tenant-concurrency:tenant_abc",
      120,
    );
  });

  it("should reject and decrement when current count exceeds max limit", async () => {
    setRedisReadyForTesting(true);
    // Default max limit in pillarAIConfig is 5
    vi.spyOn(redis, "incr").mockResolvedValue(6);
    vi.spyOn(redis, "decr").mockResolvedValue(5);

    const acquired = await acquireTenantConcurrency("tenant_busy");

    expect(acquired).toBe(false);
    expect(redis.decr).toHaveBeenCalledWith(
      "pillar-ai:tenant-concurrency:tenant_busy",
    );
  });

  it("should release tenant concurrency on job completion", async () => {
    setRedisReadyForTesting(true);
    vi.spyOn(redis, "decr").mockResolvedValue(0);
    vi.spyOn(redis, "del").mockResolvedValue(1);

    await releaseTenantConcurrency("tenant_abc");

    expect(redis.decr).toHaveBeenCalledWith(
      "pillar-ai:tenant-concurrency:tenant_abc",
    );
    expect(redis.del).toHaveBeenCalledWith(
      "pillar-ai:tenant-concurrency:tenant_abc",
    );
  });

  it("should fall back to in-memory concurrency when Redis is not ready", async () => {
    setRedisReadyForTesting(false);

    const acquired = await acquireTenantConcurrency("tenant_in_mem");
    expect(acquired).toBe(true);

    await releaseTenantConcurrency("tenant_in_mem");
  });
});
