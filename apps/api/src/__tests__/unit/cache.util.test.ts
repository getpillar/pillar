import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { TTLCache } from "../../common/utils/cache.util.js";

describe("TTLCache", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should set and get a value", () => {
    const cache = new TTLCache<string>(10000);
    cache.set("key1", "value1");
    expect(cache.get("key1")).toBe("value1");
  });

  it("should return undefined for expired keys", () => {
    const cache = new TTLCache<string>(5000);
    cache.set("key1", "value1");

    vi.advanceTimersByTime(5001);

    expect(cache.get("key1")).toBeUndefined();
  });

  it("should delete a key explicitly", () => {
    const cache = new TTLCache<string>(10000);
    cache.set("key1", "value1");
    
    cache.delete("key1");
    
    expect(cache.get("key1")).toBeUndefined();
  });

  it("should isolate cache entries", () => {
    const cache = new TTLCache<string>(10000);
    cache.set("key1", "value1");
    cache.set("key2", "value2");
    
    expect(cache.get("key1")).toBe("value1");
    expect(cache.get("key2")).toBe("value2");
  });

  it("should clean up expired entries periodically", () => {
    const cache = new TTLCache<string>(1000);
    cache.set("key1", "value1");
    
    // Cleanup interval is max(60000, ttlMs) = 60000
    vi.advanceTimersByTime(60001);
    
    expect(cache.get("key1")).toBeUndefined();
  });
});
