import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { RateLimiter } from "@/common/utils/rate-limiter.util.js";

describe("RateLimiter", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
        "Date",
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should allow requests under the limit", async () => {
    const limiter = new RateLimiter(5, 10000);
    const key = "test-key";

    expect(await limiter.check(key)).toBe(true); // 1
    expect(await limiter.check(key)).toBe(true); // 2
    expect(await limiter.check(key)).toBe(true); // 3
    expect(await limiter.check(key)).toBe(true); // 4
    expect(await limiter.check(key)).toBe(true); // 5
  });

  it("should block requests at the limit", async () => {
    const limiter = new RateLimiter(3, 10000);
    const key = "test-limit";

    await limiter.check(key);
    await limiter.check(key);
    await limiter.check(key);

    // 4th attempt should be blocked
    expect(await limiter.check(key)).toBe(false);
  });

  it("should reset the limit after the window expires", async () => {
    const limiter = new RateLimiter(1, 5000);
    const key = "test-expiry";

    expect(await limiter.check(key)).toBe(true);
    expect(await limiter.check(key)).toBe(false); // blocked

    // Advance time past the window
    vi.setSystemTime(Date.now() + 5001);
    vi.advanceTimersByTime(5001);

    expect(await limiter.check(key)).toBe(true); // allowed again
  });

  it("should explicitly reset a key", async () => {
    const limiter = new RateLimiter(1, 5000);
    const key = "test-reset";

    expect(await limiter.check(key)).toBe(true);
    expect(await limiter.check(key)).toBe(false);

    await limiter.reset(key);

    expect(await limiter.check(key)).toBe(true);
  });

  it("should isolate limits per key", async () => {
    const limiter = new RateLimiter(1, 5000);

    expect(await limiter.check("user-1")).toBe(true);
    expect(await limiter.check("user-1")).toBe(false);

    expect(await limiter.check("user-2")).toBe(true); // Different key is unaffected
  });

  it("should prune expired entries during cleanup interval", async () => {
    const limiter = new RateLimiter(1, 5000);
    await limiter.check("expiring-key");

    // The setInterval in the constructor runs every 60000ms
    vi.setSystemTime(Date.now() + 60001);
    vi.advanceTimersByTime(60001);

    // We can't directly check private state, but we can verify it doesn't crash
    // and behaves correctly.
    expect(await limiter.check("expiring-key")).toBe(true);
  });
});
