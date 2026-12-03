import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  RateLimiter,
  enforceRateLimit,
  AccountLockoutTracker,
  buildAccountLockoutKey,
  enforceAccountLockout,
  recordAccountLockoutFailure,
} from "@/common/utils/rate-limiter.util.js";
import { ServiceUnavailableError } from "@/common/errors.js";
import { redis } from "@/common/redis.js";

vi.mock("@/common/redis.js", () => ({
  redis: {
    status: "ready",
    incr: vi.fn(),
    pexpire: vi.fn(),
    del: vi.fn(),
    get: vi.fn(),
    set: vi.fn(),
  },
}));

describe("RateLimiter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  describe("Constructor Prefix Validation & Normalization", () => {
    it("throws an error if prefix is empty or whitespace", () => {
      expect(() => new RateLimiter(5, 10000, "")).toThrow(
        /RateLimiter requires a non-empty prefix/,
      );
      expect(() => new RateLimiter(5, 10000, "   ")).toThrow(
        /RateLimiter requires a non-empty prefix/,
      );
    });

    it("throws an error if prefix is the generic default 'rl:' or 'rl'", () => {
      expect(() => new RateLimiter(5, 10000, "rl:")).toThrow(
        /is too generic. Specify a unique domain prefix/,
      );
      expect(() => new RateLimiter(5, 10000, "rl")).toThrow(
        /is too generic. Specify a unique domain prefix/,
      );
    });

    it("normalizes prefix by appending trailing colon if omitted", () => {
      const limiter = new RateLimiter(5, 10000, "rl:auth:login");
      expect(limiter.getPrefix()).toBe("rl:auth:login:");
    });

    it("preserves trailing colon if already present", () => {
      const limiter = new RateLimiter(5, 10000, "rl:auth:login:");
      expect(limiter.getPrefix()).toBe("rl:auth:login:");
    });

    it("exposes limit and windowMs via getters", () => {
      const limiter = new RateLimiter(42, 60000, "rl:custom:");
      expect(limiter.getLimit()).toBe(42);
      expect(limiter.getWindowMs()).toBe(60000);
    });
  });

  describe("In-Memory Limit Enforcement", () => {
    it("should allow requests under the limit", async () => {
      const limiter = new RateLimiter(5, 10000, "rl:test:allow:");
      const key = "test-key";

      expect(await limiter.check(key)).toBe(true); // 1
      expect(await limiter.check(key)).toBe(true); // 2
      expect(await limiter.check(key)).toBe(true); // 3
      expect(await limiter.check(key)).toBe(true); // 4
      expect(await limiter.check(key)).toBe(true); // 5
    });

    it("should block requests at the limit", async () => {
      const limiter = new RateLimiter(3, 10000, "rl:test:block:");
      const key = "test-limit";

      await limiter.check(key);
      await limiter.check(key);
      await limiter.check(key);

      // 4th attempt should be blocked
      expect(await limiter.check(key)).toBe(false);
    });

    it("should reset the limit after the window expires", async () => {
      const limiter = new RateLimiter(1, 5000, "rl:test:expiry:");
      const key = "test-expiry";

      expect(await limiter.check(key)).toBe(true);
      expect(await limiter.check(key)).toBe(false); // blocked

      // Advance time past the window
      vi.advanceTimersByTime(5001);

      expect(await limiter.check(key)).toBe(true); // allowed again
    });

    it("should explicitly reset a key", async () => {
      const limiter = new RateLimiter(1, 5000, "rl:test:reset:");
      const key = "test-reset";

      expect(await limiter.check(key)).toBe(true);
      expect(await limiter.check(key)).toBe(false);

      await limiter.reset(key);

      expect(await limiter.check(key)).toBe(true);
    });

    it("should isolate limits per key", async () => {
      const limiter = new RateLimiter(1, 5000, "rl:test:isolation:");

      expect(await limiter.check("user-1")).toBe(true);
      expect(await limiter.check("user-1")).toBe(false);

      expect(await limiter.check("user-2")).toBe(true); // Different key is unaffected
    });

    it("should prune expired entries during cleanup interval", async () => {
      const limiter = new RateLimiter(1, 5000, "rl:test:cleanup:");
      await limiter.check("expiring-key");

      // The setInterval in the constructor runs every 60000ms
      vi.advanceTimersByTime(60001);

      expect(await limiter.check("expiring-key")).toBe(true);
    });
  });

  describe("P0-04 Prefix Collision Prevention Between Independent Limiters", () => {
    it("does not cross-contaminate counters between different limiters on the same IP", async () => {
      const loginLimiter = new RateLimiter(2, 60000, "rl:auth:login:");
      const jwtLimiter = new RateLimiter(5, 60000, "rl:auth:jwt:");
      const sharedIp = "198.51.100.25";

      // Exhaust loginLimiter (2 attempts)
      expect(await loginLimiter.check(sharedIp)).toBe(true);
      expect(await loginLimiter.check(sharedIp)).toBe(true);
      expect(await loginLimiter.check(sharedIp)).toBe(false); // Login is now rate limited!

      // jwtLimiter sharing the same IP must remain unaffected and NOT blocked
      expect(await jwtLimiter.check(sharedIp)).toBe(true);
      expect(await jwtLimiter.check(sharedIp)).toBe(true);
      expect(await jwtLimiter.check(sharedIp)).toBe(true);
    });

    it("does not wipe other limiters' state when resetting one limiter", async () => {
      const loginLimiter = new RateLimiter(5, 60000, "rl:auth:login:");
      const resetPasswordLimiter = new RateLimiter(
        2,
        60000,
        "rl:auth:password-reset:",
      );
      const sharedIp = "198.51.100.25";

      // Exhaust password reset limiter
      expect(await resetPasswordLimiter.check(sharedIp)).toBe(true);
      expect(await resetPasswordLimiter.check(sharedIp)).toBe(true);
      expect(await resetPasswordLimiter.check(sharedIp)).toBe(false); // Blocked

      // Now successful login triggers reset on loginLimiter
      await loginLimiter.reset(sharedIp);

      // resetPasswordLimiter MUST STILL be blocked (its counter was not wiped by login reset!)
      expect(await resetPasswordLimiter.check(sharedIp)).toBe(false);
    });
  });

  describe("Redis Key Formatting & Command Issuance", () => {
    it("formats full Redis keys with the designated prefix during check and reset", async () => {
      const loginLimiter = new RateLimiter(5, 60000, "rl:auth:login:", {
        isTest: false,
        isDev: false,
      });
      const jwtLimiter = new RateLimiter(2000, 60000, "rl:auth:jwt:", {
        isTest: false,
        isDev: false,
      });
      const ip = "203.0.113.50";

      vi.mocked(redis.incr).mockResolvedValue(1);

      // Check loginLimiter
      await loginLimiter.check(ip);
      expect(redis.incr).toHaveBeenCalledWith("rl:auth:login:203.0.113.50");
      expect(redis.pexpire).toHaveBeenCalledWith(
        "rl:auth:login:203.0.113.50",
        60000,
      );

      // Check jwtLimiter
      await jwtLimiter.check(ip);
      expect(redis.incr).toHaveBeenCalledWith("rl:auth:jwt:203.0.113.50");
      expect(redis.pexpire).toHaveBeenCalledWith(
        "rl:auth:jwt:203.0.113.50",
        60000,
      );

      // Reset loginLimiter
      await loginLimiter.reset(ip);
      expect(redis.del).toHaveBeenCalledWith("rl:auth:login:203.0.113.50");
      // Verify redis.del was NOT called on the jwtLimiter key
      expect(redis.del).not.toHaveBeenCalledWith("rl:auth:jwt:203.0.113.50");
    });

    it("fails closed with ServiceUnavailableError on Redis error when failClosed is true, while fail-open limiter returns true", async () => {
      const authLimiter = new RateLimiter(5, 60000, "rl:auth:login:", {
        isTest: false,
        isDev: false,
        failClosed: true,
      });
      const jwtLimiter = new RateLimiter(2000, 60000, "rl:auth:jwt:", {
        isTest: false,
        isDev: false,
        failClosed: false,
      });

      vi.mocked(redis.incr).mockRejectedValue(new Error("Redis unavailable"));

      await expect(authLimiter.check("198.51.100.1")).rejects.toThrow(
        ServiceUnavailableError,
      );
      await expect(jwtLimiter.check("198.51.100.1")).resolves.toBe(true);
    });

    it("enforceRateLimit sends 429 on limit exceeded and 503 on fail-closed Redis outage", async () => {
      const authLimiter = new RateLimiter(1, 60000, "rl:auth:login:", {
        isTest: false,
        isDev: false,
        failClosed: true,
      });

      const makeMockReply = () => {
        const send = vi.fn();
        const status = vi.fn(() => ({ send }));
        return { status, send };
      };

      // 1. Over limit -> 429
      vi.mocked(redis.incr).mockResolvedValueOnce(2);
      const reply429 = makeMockReply();
      const allowed1 = await enforceRateLimit(
        authLimiter,
        "198.51.100.2",
        reply429 as never,
        "TOO_MANY_REQUESTS",
        "Too many attempts",
      );
      expect(allowed1).toBe(false);
      expect(reply429.status).toHaveBeenCalledWith(429);

      // 2. Redis down -> 503
      vi.mocked(redis.incr).mockRejectedValueOnce(new Error("Redis down"));
      const reply503 = makeMockReply();
      const allowed2 = await enforceRateLimit(
        authLimiter,
        "198.51.100.2",
        reply503 as never,
        "TOO_MANY_REQUESTS",
        "Too many attempts",
      );
      expect(allowed2).toBe(false);
      expect(reply503.status).toHaveBeenCalledWith(503);
    });
  });

  describe("AccountLockoutTracker (SEC-01)", () => {
    it("derives case-insensitive, tenant-aware, privacy-preserving SHA-256 keys", () => {
      const k1 = buildAccountLockoutKey("  Alice@Example.COM ");
      const k2 = buildAccountLockoutKey("alice@example.com");
      const k3 = buildAccountLockoutKey("alice@example.com", "Tenant-1");
      const k4 = buildAccountLockoutKey("alice@example.com", "tenant-1");
      const k5 = buildAccountLockoutKey("alice@example.com", "tenant-2");

      expect(k1).toBe(k2);
      expect(k3).toBe(k4);
      expect(k1).not.toBe(k3);
      expect(k3).not.toBe(k5);
      expect(k1).toMatch(/^[0-9a-f]{32}$/);
      expect(k1).not.toContain("alice");
    });

    it("enforces exponential lockout durations and clears cleanly on reset", async () => {
      const tracker = new AccountLockoutTracker("rl:test:acct-lock:", {
        maxFailedAttempts: 3,
        baseLockoutMs: 60_000,
        maxLockoutMs: 300_000,
        failureWindowMs: 600_000,
      });
      const accountKey = buildAccountLockoutKey("victim@example.com");

      expect((await tracker.recordFailure(accountKey)).locked).toBe(false);
      expect((await tracker.recordFailure(accountKey)).locked).toBe(false);

      // 3rd failure triggers 60s lock
      const third = await tracker.recordFailure(accountKey);
      expect(third.locked).toBe(true);
      expect(third.retryAfterSeconds).toBe(60);

      // Subsequent failure scales to 120s -> 240s -> capped at 300s
      vi.advanceTimersByTime(61_000);
      expect((await tracker.checkStatus(accountKey)).locked).toBe(false);
      expect((await tracker.recordFailure(accountKey)).retryAfterSeconds).toBe(
        120,
      );

      vi.advanceTimersByTime(121_000);
      expect((await tracker.recordFailure(accountKey)).retryAfterSeconds).toBe(
        240,
      );

      vi.advanceTimersByTime(241_000);
      expect((await tracker.recordFailure(accountKey)).retryAfterSeconds).toBe(
        300,
      );

      await tracker.reset(accountKey);
      const afterReset = await tracker.checkStatus(accountKey);
      expect(afterReset.locked).toBe(false);
      expect(afterReset.failedAttempts).toBe(0);
    });

    it("stores hashed failure/lock keys in Redis and fails closed on Redis outage", async () => {
      const tracker = new AccountLockoutTracker("rl:auth:acct-lock:", {
        maxFailedAttempts: 2,
        baseLockoutMs: 30_000,
        isTest: false,
        failClosed: true,
      });
      const accountKey = buildAccountLockoutKey("redis@example.com");

      vi.mocked(redis.incr).mockResolvedValueOnce(2);
      const status = await tracker.recordFailure(accountKey);
      expect(status.locked).toBe(true);
      expect(redis.incr).toHaveBeenCalledWith(
        `rl:auth:acct-lock:fail:${accountKey}`,
      );
      expect(redis.set).toHaveBeenCalledWith(
        `rl:auth:acct-lock:lock:${accountKey}`,
        expect.any(String),
        "PX",
        30_000,
      );

      const makeMockReply = () => {
        const header = vi.fn();
        const send = vi.fn();
        const statusFn = vi.fn(() => ({ send }));
        return { header, status: statusFn, send };
      };

      const futureTs = Date.now() + 25_000;
      vi.mocked(redis.get).mockResolvedValueOnce(String(futureTs));
      const reply429 = makeMockReply();
      const allowed = await enforceAccountLockout(
        tracker,
        accountKey,
        reply429 as never,
      );
      expect(allowed).toBe(false);
      expect(reply429.header).toHaveBeenCalledWith("Retry-After", "25");
      expect(reply429.status).toHaveBeenCalledWith(429);

      vi.mocked(redis.incr).mockRejectedValueOnce(new Error("ECONNREFUSED"));
      const reply503 = makeMockReply();
      const recorded = await recordAccountLockoutFailure(
        tracker,
        accountKey,
        reply503 as never,
      );
      expect(recorded).toBe(false);
      expect(reply503.status).toHaveBeenCalledWith(503);
    });
  });
});
