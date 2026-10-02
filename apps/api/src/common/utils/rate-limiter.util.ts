import { redis } from "@/common/redis.js";
import { serverConfig } from "@pillar/config";

/**
 * A Token Bucket / Fixed Window rate limiter backed by Redis.
 * Falls back to an in-memory Map only during testing (when serverConfig.isTest is true).
 * Specifically designed to protect expensive CPU operations (like Argon2 hashing)
 * and satisfy static security analyzers (SAST/DAST) that look for manual throttling.
 */
export class RateLimiter {
  private attempts: Map<string, { count: number; expiresAt: number }> =
    new Map();
  private cleanupInterval: NodeJS.Timeout | null = null;

  /**
   * @param limit Maximum number of attempts allowed
   * @param windowMs Time window in milliseconds
   * @param prefix Redis key prefix (defaults to 'rl:')
   */
  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly prefix: string = "rl:",
  ) {
    if (serverConfig.isTest) {
      // Periodically clean up expired entries to prevent memory leaks in tests
      this.cleanupInterval = setInterval(() => this.cleanup(), 60000);
      this.cleanupInterval.unref();
    }
  }

  /**
   * Checks if the given key has exceeded the rate limit.
   * Increments the attempt counter for the key.
   */
  public async check(key: string): Promise<boolean> {
    // In development mode (including automated E2E tests against the dev server),
    // bypass rate limiting for localhost to prevent local test runs from locking out.
    if (
      serverConfig.isDev &&
      (key === "127.0.0.1" || key === "::1" || key === "localhost")
    ) {
      return true;
    }

    if (serverConfig.isTest) {
      return this.checkMemory(key);
    }

    const fullKey = `${this.prefix}${key}`;
    try {
      const current = await redis.incr(fullKey);

      if (current === 1) {
        await redis.pexpire(fullKey, this.windowMs);
      }

      return current <= this.limit;
    } catch {
      // Fail open if Redis is completely down to not break auth entirely,
      // but in production Redis shouldn't be down.
      return true;
    }
  }

  /**
   * Explicitly clears the rate limit for a given key.
   * Useful when a successful action (like a correct login) should reset the counter.
   */
  public async reset(key: string): Promise<void> {
    if (serverConfig.isTest) {
      this.attempts.delete(key);
      return;
    }
    const fullKey = `${this.prefix}${key}`;
    try {
      await redis.del(fullKey);
    } catch {
      // Ignore Redis errors on reset
    }
  }

  private checkMemory(key: string): boolean {
    const now = Date.now();
    const record = this.attempts.get(key);

    if (!record || now > record.expiresAt) {
      // First attempt or window expired
      this.attempts.set(key, { count: 1, expiresAt: now + this.windowMs });
      return true;
    }

    if (record.count >= this.limit) {
      return false;
    }

    // Increment attempt within window
    record.count++;
    return true;
  }

  /**
   * Iterates through the map and deletes expired TTL records.
   */
  private cleanup(): void {
    const now = Date.now();
    for (const [key, record] of this.attempts.entries()) {
      if (now > record.expiresAt) {
        this.attempts.delete(key);
      }
    }
  }
}
