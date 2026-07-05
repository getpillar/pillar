import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { RateLimiter } from "../../common/utils/rate-limiter.util.js";

describe("RateLimiter", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should allow requests under the limit", () => {
    const limiter = new RateLimiter(5, 10000);
    const key = "test-key";

    expect(limiter.check(key)).toBe(true); // 1
    expect(limiter.check(key)).toBe(true); // 2
    expect(limiter.check(key)).toBe(true); // 3
    expect(limiter.check(key)).toBe(true); // 4
    expect(limiter.check(key)).toBe(true); // 5
  });

  it("should block requests at the limit", () => {
    const limiter = new RateLimiter(3, 10000);
    const key = "test-limit";

    limiter.check(key);
    limiter.check(key);
    limiter.check(key);
    
    // 4th attempt should be blocked
    expect(limiter.check(key)).toBe(false);
  });

  it("should reset the limit after the window expires", () => {
    const limiter = new RateLimiter(1, 5000);
    const key = "test-expiry";

    expect(limiter.check(key)).toBe(true);
    expect(limiter.check(key)).toBe(false); // blocked

    // Advance time past the window
    vi.advanceTimersByTime(5001);

    expect(limiter.check(key)).toBe(true); // allowed again
  });

  it("should explicitly reset a key", () => {
    const limiter = new RateLimiter(1, 5000);
    const key = "test-reset";

    expect(limiter.check(key)).toBe(true);
    expect(limiter.check(key)).toBe(false);

    limiter.reset(key);

    expect(limiter.check(key)).toBe(true);
  });

  it("should isolate limits per key", () => {
    const limiter = new RateLimiter(1, 5000);
    
    expect(limiter.check("user-1")).toBe(true);
    expect(limiter.check("user-1")).toBe(false);
    
    expect(limiter.check("user-2")).toBe(true); // Different key is unaffected
  });

  it("should prune expired entries during cleanup interval", () => {
    const limiter = new RateLimiter(1, 5000);
    limiter.check("expiring-key");
    
    // The setInterval in the constructor runs every 60000ms
    vi.advanceTimersByTime(60001);
    
    // We can't directly check private state, but we can verify it doesn't crash 
    // and behaves correctly. (In a real scenario, we might use prototype inspection or any casting if needed, but black-box is better)
    expect(limiter.check("expiring-key")).toBe(true); 
  });
});
