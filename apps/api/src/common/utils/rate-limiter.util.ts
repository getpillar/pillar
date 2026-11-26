import { redis } from "@/common/redis.js";
import { serverConfig } from "@pillar/config";

export interface RateLimiterOptions {
  isTest?: boolean;
  isDev?: boolean;
}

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
  public readonly prefix: string;
  private readonly isTestMode: boolean;
  private readonly isDevMode: boolean;

  /**
   * @param limit Maximum number of attempts allowed
   * @param windowMs Time window in milliseconds
   * @param prefix Explicit Redis key prefix namespace (e.g. 'rl:auth:login:'). Must not be empty or generic 'rl:'.
   * @param options Optional environment overrides for testing
   */
  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    prefix: string,
    options?: RateLimiterOptions,
  ) {
    if (!prefix || typeof prefix !== "string" || prefix.trim() === "") {
      throw new Error(
        "RateLimiter requires a non-empty prefix to prevent Redis key collisions.",
      );
    }

    const trimmed = prefix.trim();
    if (trimmed === "rl:" || trimmed === "rl") {
      throw new Error(
        `RateLimiter prefix '${prefix}' is too generic. Specify a unique domain prefix (e.g. 'rl:auth:login:').`,
      );
    }

    this.prefix = trimmed.endsWith(":") ? trimmed : `${trimmed}:`;
    this.isTestMode = options?.isTest ?? serverConfig.isTest;
    this.isDevMode = options?.isDev ?? serverConfig.isDev;

    if (this.isTestMode) {
      // Periodically clean up expired entries to prevent memory leaks in tests
      this.cleanupInterval = setInterval(() => this.cleanup(), 60000);
      this.cleanupInterval.unref();
    }
  }

  /**
   * Returns the normalized Redis key prefix.
   */
  public getPrefix(): string {
    return this.prefix;
  }

  /**
   * Returns the maximum attempt limit.
   */
  public getLimit(): number {
    return this.limit;
  }

  /**
   * Returns the window duration in milliseconds.
   */
  public getWindowMs(): number {
    return this.windowMs;
  }

  /**
   * Checks if the given key has exceeded the rate limit.
   * Increments the attempt counter for the key.
   */
  public async check(key: string): Promise<boolean> {
    // In development mode (including automated E2E tests against the dev server),
    // bypass rate limiting for localhost to prevent local test runs from locking out.
    if (
      this.isDevMode &&
      (key === "127.0.0.1" || key === "::1" || key === "localhost")
    ) {
      return true;
    }

    if (this.isTestMode) {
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
    const fullKey = `${this.prefix}${key}`;
    if (this.isTestMode) {
      this.attempts.delete(fullKey);
      return;
    }
    try {
      await redis.del(fullKey);
    } catch {
      // Ignore Redis errors on reset
    }
  }

  private checkMemory(key: string): boolean {
    const now = Date.now();
    const fullKey = `${this.prefix}${key}`;
    const record = this.attempts.get(fullKey);

    if (!record || now > record.expiresAt) {
      // First attempt or window expired
      this.attempts.set(fullKey, { count: 1, expiresAt: now + this.windowMs });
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
