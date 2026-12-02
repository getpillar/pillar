import type { FastifyReply } from "fastify";
import { redis } from "@/common/redis.js";
import { logger } from "@/common/logger.js";
import { ServiceUnavailableError } from "@/common/errors.js";
import {
  sendServiceUnavailable,
  sendTooManyRequests,
} from "@/common/utils/response.util.js";
import { serverConfig } from "@pillar/config";

export interface RateLimiterOptions {
  isTest?: boolean;
  isDev?: boolean;
  /**
   * When true, Redis unavailability in non-test environments throws
   * ServiceUnavailableError (503) instead of failing open.
   * Should be enabled for authentication / brute-force limiters (/auth/*).
   */
  failClosed?: boolean;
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
  private readonly failClosed: boolean;

  /**
   * @param limit Maximum number of attempts allowed
   * @param windowMs Time window in milliseconds
   * @param prefix Explicit Redis key prefix namespace (e.g. 'rl:auth:login:'). Must not be empty or generic 'rl:'.
   * @param options Optional environment overrides for testing and failure mode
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
    this.failClosed = options?.failClosed ?? false;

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
      const redisStatus = (redis as { status?: string }).status;
      if (
        typeof redisStatus === "string" &&
        redisStatus !== "ready" &&
        redisStatus !== "connect"
      ) {
        throw new Error(`Redis connection not ready (status: ${redisStatus})`);
      }

      const current = await redis.incr(fullKey);

      if (current === 1) {
        await redis.pexpire(fullKey, this.windowMs);
      }

      return current <= this.limit;
    } catch (err) {
      if (this.failClosed) {
        logger.error(
          { err, prefix: this.prefix },
          "[RateLimiter] Redis unavailable on fail-closed auth limiter",
        );
        throw new ServiceUnavailableError(
          "Authentication rate-limiting store is temporarily unavailable",
          "SERVICE_UNAVAILABLE",
        );
      }

      logger.warn(
        { err, prefix: this.prefix },
        "[RateLimiter] Redis unavailable on fail-open limiter; permitting request",
      );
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

/**
 * Enforces a RateLimiter on a Fastify route, returning HTTP 429 when throttled
 * or HTTP 503 when a fail-closed limiter's Redis backend is unavailable.
 * Returns true if the request is permitted to proceed, false if the reply was already sent.
 */
export async function enforceRateLimit(
  limiter: RateLimiter,
  key: string,
  reply: FastifyReply,
  rateLimitCode: string,
  rateLimitMessage: string,
): Promise<boolean> {
  try {
    const allowed = await limiter.check(key);
    if (!allowed) {
      sendTooManyRequests(reply, rateLimitCode, rateLimitMessage);
      return false;
    }
    return true;
  } catch (err) {
    if (err instanceof ServiceUnavailableError) {
      sendServiceUnavailable(reply, err.code, err.message);
      return false;
    }
    throw err;
  }
}
