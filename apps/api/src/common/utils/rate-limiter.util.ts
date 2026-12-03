import { createHash } from "node:crypto";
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

export interface AccountLockoutOptions {
  /** Number of consecutive failed attempts before initial lockout triggers (default: 5). */
  maxFailedAttempts?: number;
  /** Initial lockout duration in ms when maxFailedAttempts is reached (default: 60_000). */
  baseLockoutMs?: number;
  /** Maximum exponential lockout cap in ms (default: 3_600_000 = 1 hour). */
  maxLockoutMs?: number;
  /** Rolling failure counter TTL in ms when below threshold (default: 3_600_000 = 1 hour). */
  failureWindowMs?: number;
  isTest?: boolean;
  /**
   * When true, Redis unavailability in non-test environments throws
   * ServiceUnavailableError (503) instead of failing open.
   */
  failClosed?: boolean;
}

export interface AccountLockoutStatus {
  locked: boolean;
  retryAfterSeconds: number;
  failedAttempts: number;
  lockedUntil: number | null;
}

interface MemoryLockoutRecord {
  failedAttempts: number;
  expiresAt: number;
  lockedUntil: number | null;
}

const DEFAULT_ACCOUNT_MAX_FAILURES = 5;
const DEFAULT_ACCOUNT_BASE_LOCKOUT_MS = 60_000;
const DEFAULT_ACCOUNT_MAX_LOCKOUT_MS = 60 * 60 * 1000;
const DEFAULT_ACCOUNT_FAILURE_WINDOW_MS = 60 * 60 * 1000;

/**
 * Derives a fixed-length privacy-preserving account key from email and optional tenantId.
 * Hashing ensures raw user emails are never written into Redis keyspace.
 */
export function buildAccountLockoutKey(
  email: string,
  tenantId?: string,
): string {
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedTenant = tenantId?.trim().toLowerCase();
  const identifier = normalizedTenant
    ? `${normalizedTenant}:${normalizedEmail}`
    : normalizedEmail;
  return createHash("sha256").update(identifier).digest("hex").slice(0, 32);
}

/**
 * Per-account exponential brute-force lockout backed by Redis (in-memory in tests).
 * Pairs with IP-based `RateLimiter` so distributed credential stuffing across proxies
 * cannot bypass protection while valid users on shared NATs do not collide.
 */
export class AccountLockoutTracker {
  private readonly records: Map<string, MemoryLockoutRecord> = new Map();
  private cleanupInterval: NodeJS.Timeout | null = null;
  public readonly prefix: string;
  private readonly maxFailedAttempts: number;
  private readonly baseLockoutMs: number;
  private readonly maxLockoutMs: number;
  private readonly failureWindowMs: number;
  private readonly isTestMode: boolean;
  private readonly failClosed: boolean;

  constructor(prefix: string, options?: AccountLockoutOptions) {
    if (!prefix || typeof prefix !== "string" || prefix.trim() === "") {
      throw new Error(
        "AccountLockoutTracker requires a non-empty prefix to prevent Redis key collisions.",
      );
    }

    const trimmed = prefix.trim();
    this.prefix = trimmed.endsWith(":") ? trimmed : `${trimmed}:`;
    this.maxFailedAttempts =
      options?.maxFailedAttempts ?? DEFAULT_ACCOUNT_MAX_FAILURES;
    this.baseLockoutMs =
      options?.baseLockoutMs ?? DEFAULT_ACCOUNT_BASE_LOCKOUT_MS;
    this.maxLockoutMs = options?.maxLockoutMs ?? DEFAULT_ACCOUNT_MAX_LOCKOUT_MS;
    this.failureWindowMs =
      options?.failureWindowMs ?? DEFAULT_ACCOUNT_FAILURE_WINDOW_MS;
    this.isTestMode = options?.isTest ?? serverConfig.isTest;
    this.failClosed = options?.failClosed ?? true;

    if (this.isTestMode) {
      this.cleanupInterval = setInterval(() => this.cleanup(), 60_000);
      this.cleanupInterval.unref();
    }
  }

  public computeLockoutDurationMs(failedAttempts: number): number {
    if (failedAttempts < this.maxFailedAttempts) {
      return 0;
    }
    const exponent = Math.min(20, failedAttempts - this.maxFailedAttempts);
    return Math.min(this.maxLockoutMs, this.baseLockoutMs * 2 ** exponent);
  }

  private assertRedisReady(): void {
    const redisStatus = (redis as { status?: string }).status;
    if (
      typeof redisStatus === "string" &&
      redisStatus !== "ready" &&
      redisStatus !== "connect"
    ) {
      throw new Error(`Redis connection not ready (status: ${redisStatus})`);
    }
  }

  private handleRedisFailure(err: unknown): ServiceUnavailableError {
    logger.error(
      { err, prefix: this.prefix },
      "[AccountLockoutTracker] Redis unavailable on fail-closed account lockout",
    );
    return new ServiceUnavailableError(
      "Authentication rate-limiting store is temporarily unavailable",
      "SERVICE_UNAVAILABLE",
    );
  }

  public async checkStatus(accountKey: string): Promise<AccountLockoutStatus> {
    if (this.isTestMode) {
      return this.checkStatusMemory(accountKey);
    }

    const lockKey = `${this.prefix}lock:${accountKey}`;
    try {
      this.assertRedisReady();
      const rawLockedUntil = await redis.get(lockKey);
      if (!rawLockedUntil) {
        return {
          locked: false,
          retryAfterSeconds: 0,
          failedAttempts: 0,
          lockedUntil: null,
        };
      }
      const lockedUntil = Number(rawLockedUntil);
      const now = Date.now();
      if (!Number.isFinite(lockedUntil) || lockedUntil <= now) {
        return {
          locked: false,
          retryAfterSeconds: 0,
          failedAttempts: this.maxFailedAttempts,
          lockedUntil: null,
        };
      }
      return {
        locked: true,
        retryAfterSeconds: Math.max(1, Math.ceil((lockedUntil - now) / 1000)),
        failedAttempts: this.maxFailedAttempts,
        lockedUntil,
      };
    } catch (err) {
      if (this.failClosed) {
        throw this.handleRedisFailure(err);
      }
      logger.warn(
        { err, prefix: this.prefix },
        "[AccountLockoutTracker] Redis unavailable on fail-open check; permitting request",
      );
      return {
        locked: false,
        retryAfterSeconds: 0,
        failedAttempts: 0,
        lockedUntil: null,
      };
    }
  }

  public async recordFailure(
    accountKey: string,
  ): Promise<AccountLockoutStatus> {
    if (this.isTestMode) {
      return this.recordFailureMemory(accountKey);
    }

    const failKey = `${this.prefix}fail:${accountKey}`;
    const lockKey = `${this.prefix}lock:${accountKey}`;
    try {
      this.assertRedisReady();
      const failedAttempts = await redis.incr(failKey);
      const lockoutMs = this.computeLockoutDurationMs(failedAttempts);
      const retentionMs = Math.max(this.failureWindowMs, lockoutMs);
      await redis.pexpire(failKey, retentionMs);

      if (lockoutMs <= 0) {
        return {
          locked: false,
          retryAfterSeconds: 0,
          failedAttempts,
          lockedUntil: null,
        };
      }

      const lockedUntil = Date.now() + lockoutMs;
      await redis.set(lockKey, String(lockedUntil), "PX", lockoutMs);
      return {
        locked: true,
        retryAfterSeconds: Math.max(1, Math.ceil(lockoutMs / 1000)),
        failedAttempts,
        lockedUntil,
      };
    } catch (err) {
      if (this.failClosed) {
        throw this.handleRedisFailure(err);
      }
      logger.warn(
        { err, prefix: this.prefix },
        "[AccountLockoutTracker] Redis unavailable on fail-open failure recording",
      );
      return {
        locked: false,
        retryAfterSeconds: 0,
        failedAttempts: 0,
        lockedUntil: null,
      };
    }
  }

  public async reset(accountKey: string): Promise<void> {
    if (this.isTestMode) {
      this.records.delete(accountKey);
      return;
    }

    const failKey = `${this.prefix}fail:${accountKey}`;
    const lockKey = `${this.prefix}lock:${accountKey}`;
    try {
      await redis.del(failKey, lockKey);
    } catch {
      // Ignore Redis errors on reset
    }
  }

  private checkStatusMemory(accountKey: string): AccountLockoutStatus {
    const now = Date.now();
    const record = this.records.get(accountKey);
    if (!record) {
      return {
        locked: false,
        retryAfterSeconds: 0,
        failedAttempts: 0,
        lockedUntil: null,
      };
    }

    if (record.lockedUntil && record.lockedUntil > now) {
      return {
        locked: true,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((record.lockedUntil - now) / 1000),
        ),
        failedAttempts: record.failedAttempts,
        lockedUntil: record.lockedUntil,
      };
    }

    if (now > record.expiresAt) {
      this.records.delete(accountKey);
      return {
        locked: false,
        retryAfterSeconds: 0,
        failedAttempts: 0,
        lockedUntil: null,
      };
    }

    return {
      locked: false,
      retryAfterSeconds: 0,
      failedAttempts: record.failedAttempts,
      lockedUntil: null,
    };
  }

  private recordFailureMemory(accountKey: string): AccountLockoutStatus {
    const now = Date.now();
    const existing = this.records.get(accountKey);
    const active = existing && now <= existing.expiresAt ? existing : undefined;

    const failedAttempts = (active?.failedAttempts ?? 0) + 1;
    const lockoutMs = this.computeLockoutDurationMs(failedAttempts);
    const lockedUntil = lockoutMs > 0 ? now + lockoutMs : null;
    const expiresAt = now + Math.max(this.failureWindowMs, lockoutMs);

    this.records.set(accountKey, {
      failedAttempts,
      expiresAt,
      lockedUntil,
    });

    return {
      locked: lockoutMs > 0,
      retryAfterSeconds:
        lockoutMs > 0 ? Math.max(1, Math.ceil(lockoutMs / 1000)) : 0,
      failedAttempts,
      lockedUntil,
    };
  }

  private cleanup(): void {
    const now = Date.now();
    for (const [key, record] of this.records.entries()) {
      if (
        now > record.expiresAt &&
        (!record.lockedUntil || now > record.lockedUntil)
      ) {
        this.records.delete(key);
      }
    }
  }
}

/**
 * Enforces per-account exponential lockout before verifying credentials.
 * Returns true if allowed to proceed, false if 429/503 reply was sent.
 */
export async function enforceAccountLockout(
  tracker: AccountLockoutTracker,
  accountKey: string,
  reply: FastifyReply,
  rateLimitCode = "TOO_MANY_REQUESTS",
  rateLimitMessage = "Too many login attempts for this account — please try again later",
): Promise<boolean> {
  try {
    const status = await tracker.checkStatus(accountKey);
    if (status.locked) {
      reply.header("Retry-After", String(status.retryAfterSeconds));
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

/**
 * Records a failed authentication attempt for an account.
 * Returns false if Redis is unavailable on a fail-closed tracker (503 reply already sent).
 */
export async function recordAccountLockoutFailure(
  tracker: AccountLockoutTracker,
  accountKey: string,
  reply: FastifyReply,
): Promise<boolean> {
  try {
    await tracker.recordFailure(accountKey);
    return true;
  } catch (err) {
    if (err instanceof ServiceUnavailableError) {
      sendServiceUnavailable(reply, err.code, err.message);
      return false;
    }
    throw err;
  }
}
