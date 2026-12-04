import { redis } from "./redis.js";
import { prisma } from "@pillar/database";
import { logger } from "./logger.js";
import { pillarAIConfig } from "@pillar/config";

export const DEFAULT_MONTHLY_TOKEN_BUDGET = 1_000_000; // 1,000,000 tokens/month
export const DEFAULT_MONTHLY_SPEND_CAP_USD = 50.0; // $50.00 USD/month
export const DEFAULT_MAX_CHAT_RPM = 20; // 20 chat requests/minute per tenant
export const DEFAULT_MAX_CONCURRENT_REQUESTS =
  pillarAIConfig.maxConcurrentPerTenant || 5;

const MONTH_TTL_SECONDS = 35 * 86400; // 35 days (covers billing period + grace)
const RPM_TTL_SECONDS = 70; // 70 seconds for 1-minute window

// In-memory state fallbacks when Redis is not running or during local unit tests
const inMemoryRateLimits = new Map<
  string,
  { count: number; expiresAt: number }
>();
const inMemoryTokenUsage = new Map<string, number>();
const inMemorySpendUsage = new Map<string, number>();

function isRedisReady(): boolean {
  return redis.status === "ready";
}

export function getCurrentMonthKey(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function getTokensRedisKey(tenantId: string, monthKey: string): string {
  return `pillar-ai:budget:tokens:${tenantId}:${monthKey}`;
}

export function getSpendRedisKey(tenantId: string, monthKey: string): string {
  return `pillar-ai:budget:spend:${tenantId}:${monthKey}`;
}

export function getRateLimitRedisKey(
  tenantId: string,
  minuteBucket: number,
): string {
  return `pillar-ai:ratelimit:rpm:${tenantId}:${minuteBucket}`;
}

export interface BudgetCheckResult {
  allowed: boolean;
  reason?: string;
  currentTokens: number;
  tokenBudget: number;
  currentSpendUsd: number;
  spendCapUsd: number;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  count: number;
  limit: number;
  retryAfterSeconds: number;
}

/**
 * Checks per-tenant chat rate limit (max 20 requests per minute).
 */
export async function checkTenantRateLimit(
  tenantId: string,
  limit: number = DEFAULT_MAX_CHAT_RPM,
): Promise<RateLimitCheckResult> {
  if (!tenantId) {
    return { allowed: true, count: 0, limit, retryAfterSeconds: 0 };
  }

  const minuteBucket = Math.floor(Date.now() / 60000);
  const key = getRateLimitRedisKey(tenantId, minuteBucket);
  const now = Date.now();
  const secondsIntoMinute = Math.floor(now / 1000) % 60;
  const retryAfterSeconds = Math.max(1, 60 - secondsIntoMinute);

  if (isRedisReady()) {
    try {
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, RPM_TTL_SECONDS);
      }

      if (count > limit) {
        logger.warn(
          { tenantId, count, limit, retryAfterSeconds },
          "[TenantBudget] Tenant rate limit exceeded (RPM)",
        );

        return {
          allowed: false,
          count,
          limit,
          retryAfterSeconds,
        };
      }

      return {
        allowed: true,
        count,
        limit,
        retryAfterSeconds: 0,
      };
    } catch (err) {
      logger.error(
        { err, tenantId },
        "[TenantBudget] Redis error during rate limit check; falling back to in-memory",
      );
    }
  }

  // In-memory fallback
  const existing = inMemoryRateLimits.get(key);
  let count = 1;
  if (existing && existing.expiresAt > now) {
    count = existing.count + 1;
  }
  inMemoryRateLimits.set(key, {
    count,
    expiresAt: now + RPM_TTL_SECONDS * 1000,
  });

  if (count > limit) {
    logger.warn(
      { tenantId, count, limit, retryAfterSeconds },
      "[TenantBudget] In-memory tenant rate limit exceeded (RPM)",
    );

    return {
      allowed: false,
      count,
      limit,
      retryAfterSeconds,
    };
  }

  return {
    allowed: true,
    count,
    limit,
    retryAfterSeconds: 0,
  };
}

export function getResetAtRedisKey(tenantId: string, monthKey: string): string {
  return `pillar-ai:budget:reset_at:${tenantId}:${monthKey}`;
}

/**
 * Checks whether the tenant has remaining token and spend budget for the current month.
 * Always consults PostgreSQL AITenantBudget for configured limits and overrides even when
 * Redis usage counters already exist, syncing any DB overrides back into Redis.
 */
export async function checkTenantBudget(
  tenantId: string,
): Promise<BudgetCheckResult> {
  if (!tenantId) {
    return {
      allowed: true,
      currentTokens: 0,
      tokenBudget: DEFAULT_MONTHLY_TOKEN_BUDGET,
      currentSpendUsd: 0,
      spendCapUsd: DEFAULT_MONTHLY_SPEND_CAP_USD,
    };
  }

  const monthKey = getCurrentMonthKey();
  const tokensKey = getTokensRedisKey(tenantId, monthKey);
  const spendKey = getSpendRedisKey(tenantId, monthKey);
  const resetAtKey = getResetAtRedisKey(tenantId, monthKey);

  let currentTokens = 0;
  let currentSpendUsd = 0;
  let tokenBudget = DEFAULT_MONTHLY_TOKEN_BUDGET;
  let spendCapUsd = DEFAULT_MONTHLY_SPEND_CAP_USD;

  let dbBudget: {
    monthlyTokenBudget: number;
    monthlySpendCapUsd: unknown;
    currentMonthTokensUsed: number;
    currentMonthSpendUsd: unknown;
    resetAt?: Date | string;
  } | null = null;

  try {
    dbBudget = await prisma.aITenantBudget.findUnique({
      where: { tenantId },
    });
  } catch {
    // DB unmigrated or unavailable
  }

  if (dbBudget) {
    tokenBudget = dbBudget.monthlyTokenBudget;
    spendCapUsd = Number(dbBudget.monthlySpendCapUsd);
  }

  const dbTokens = dbBudget ? dbBudget.currentMonthTokensUsed : 0;
  const dbSpendUsd = dbBudget ? Number(dbBudget.currentMonthSpendUsd) : 0;
  const dbResetAtIso = dbBudget?.resetAt
    ? new Date(dbBudget.resetAt).toISOString()
    : undefined;

  if (isRedisReady()) {
    try {
      const [cachedTokens, cachedSpend, cachedResetAt] = await Promise.all([
        redis.get(tokensKey),
        redis.get(spendKey),
        redis.get(resetAtKey),
      ]);

      const resetOccurred = Boolean(
        dbBudget &&
        dbResetAtIso &&
        cachedResetAt &&
        cachedResetAt !== dbResetAtIso,
      );

      if (cachedTokens !== null && cachedSpend !== null && !resetOccurred) {
        const redisTokens = parseInt(cachedTokens, 10) || 0;
        const redisSpendUsd = parseFloat(cachedSpend) || 0;

        currentTokens = dbBudget
          ? Math.max(redisTokens, dbTokens)
          : redisTokens;
        currentSpendUsd = dbBudget
          ? Math.max(redisSpendUsd, dbSpendUsd)
          : redisSpendUsd;

        const redisUpdates: Promise<unknown>[] = [];
        if (dbBudget && currentTokens > redisTokens) {
          redisUpdates.push(
            redis.set(tokensKey, currentTokens, "EX", MONTH_TTL_SECONDS),
          );
        }
        if (dbBudget && currentSpendUsd > redisSpendUsd) {
          redisUpdates.push(
            redis.set(
              spendKey,
              currentSpendUsd.toFixed(6),
              "EX",
              MONTH_TTL_SECONDS,
            ),
          );
        }
        if (dbResetAtIso && !cachedResetAt) {
          redisUpdates.push(
            redis.set(resetAtKey, dbResetAtIso, "EX", MONTH_TTL_SECONDS),
          );
        }
        if (redisUpdates.length > 0) {
          await Promise.all(redisUpdates);
        }
      } else if (dbBudget) {
        // Warm or apply authoritative DB reset to Redis
        currentTokens = dbTokens;
        currentSpendUsd = dbSpendUsd;
        const warmWrites: Promise<unknown>[] = [
          redis.set(tokensKey, currentTokens, "EX", MONTH_TTL_SECONDS),
          redis.set(
            spendKey,
            currentSpendUsd.toFixed(6),
            "EX",
            MONTH_TTL_SECONDS,
          ),
        ];
        if (dbResetAtIso) {
          warmWrites.push(
            redis.set(resetAtKey, dbResetAtIso, "EX", MONTH_TTL_SECONDS),
          );
        }
        await Promise.all(warmWrites);
      }
    } catch (err) {
      logger.error(
        { err, tenantId },
        "[TenantBudget] Error reading budget from Redis; falling back to in-memory",
      );
      currentTokens = Math.max(
        inMemoryTokenUsage.get(tokensKey) || 0,
        dbTokens,
      );
      currentSpendUsd = Math.max(
        inMemorySpendUsage.get(spendKey) || 0,
        dbSpendUsd,
      );
    }
  } else {
    // Read from in-memory fallback and reconcile with DB overrides
    const memTokens = inMemoryTokenUsage.get(tokensKey) || 0;
    const memSpendUsd = inMemorySpendUsage.get(spendKey) || 0;
    currentTokens = dbBudget ? Math.max(memTokens, dbTokens) : memTokens;
    currentSpendUsd = dbBudget
      ? Math.max(memSpendUsd, dbSpendUsd)
      : memSpendUsd;
    if (dbBudget) {
      inMemoryTokenUsage.set(tokensKey, currentTokens);
      inMemorySpendUsage.set(spendKey, currentSpendUsd);
    }
  }

  // Check token budget threshold
  if (currentTokens >= tokenBudget) {
    const reason = `Monthly AI token budget exhausted. Limit: ${tokenBudget.toLocaleString()} tokens. Contact administrator to upgrade.`;
    logger.warn(
      { tenantId, currentTokens, tokenBudget },
      "[TenantBudget] Token budget exhausted",
    );
    return {
      allowed: false,
      reason,
      currentTokens,
      tokenBudget,
      currentSpendUsd,
      spendCapUsd,
    };
  }

  // Check spend cap threshold
  if (currentSpendUsd >= spendCapUsd) {
    const reason = `Monthly AI spend cap reached ($${spendCapUsd.toFixed(2)}). Contact administrator to increase limit.`;
    logger.warn(
      { tenantId, currentSpendUsd, spendCapUsd },
      "[TenantBudget] Spend cap reached",
    );
    return {
      allowed: false,
      reason,
      currentTokens,
      tokenBudget,
      currentSpendUsd,
      spendCapUsd,
    };
  }

  return {
    allowed: true,
    currentTokens,
    tokenBudget,
    currentSpendUsd,
    spendCapUsd,
  };
}

/**
 * Atomically increments monthly token and spend counters in Redis (or in-memory),
 * then asynchronously synchronizes to Postgres AITenantBudget table.
 */
export async function recordTenantTokenUsage(
  tenantId: string,
  tokens: number,
  costUsd: number,
): Promise<void> {
  if (!tenantId || (tokens <= 0 && costUsd <= 0)) {
    return;
  }

  const monthKey = getCurrentMonthKey();
  const tokensKey = getTokensRedisKey(tenantId, monthKey);
  const spendKey = getSpendRedisKey(tenantId, monthKey);

  if (isRedisReady()) {
    try {
      const [newTokens] = await Promise.all([
        redis.incrby(tokensKey, tokens),
        redis.incrbyfloat(spendKey, costUsd),
      ]);

      if (newTokens === tokens) {
        await Promise.all([
          redis.expire(tokensKey, MONTH_TTL_SECONDS),
          redis.expire(spendKey, MONTH_TTL_SECONDS),
        ]);
      }
    } catch (err) {
      logger.error(
        { err, tenantId },
        "[TenantBudget] Redis error incrementing token usage counters",
      );
    }
  }

  // Maintain in-memory usage
  const memTokens = (inMemoryTokenUsage.get(tokensKey) || 0) + tokens;
  const memSpend = (inMemorySpendUsage.get(spendKey) || 0) + costUsd;
  inMemoryTokenUsage.set(tokensKey, memTokens);
  inMemorySpendUsage.set(spendKey, memSpend);

  // Asynchronous DB sync (non-blocking, fail-safe)
  syncTenantBudgetToDb(tenantId, tokens, costUsd).catch((err) => {
    logger.warn(
      { err, tenantId },
      "[TenantBudget] Failed asynchronous DB sync for tenant budget",
    );
  });
}

/**
 * Helper to manually set budget numbers (useful for tests and administrative adjustments).
 */
export async function setTenantBudgetForTesting(
  tenantId: string,
  tokens: number,
  spendUsd: number,
): Promise<void> {
  const monthKey = getCurrentMonthKey();
  const tokensKey = getTokensRedisKey(tenantId, monthKey);
  const spendKey = getSpendRedisKey(tenantId, monthKey);

  inMemoryTokenUsage.set(tokensKey, tokens);
  inMemorySpendUsage.set(spendKey, spendUsd);

  if (isRedisReady()) {
    try {
      await Promise.all([
        redis.set(tokensKey, tokens, "EX", MONTH_TTL_SECONDS),
        redis.set(spendKey, spendUsd.toFixed(6), "EX", MONTH_TTL_SECONDS),
      ]);
    } catch {
      // ignore
    }
  }
}

/**
 * Background database synchronization helper.
 */
async function syncTenantBudgetToDb(
  tenantId: string,
  tokens: number,
  costUsd: number,
): Promise<void> {
  try {
    await prisma.aITenantBudget.upsert({
      where: { tenantId },
      create: {
        tenantId,
        monthlyTokenBudget: DEFAULT_MONTHLY_TOKEN_BUDGET,
        currentMonthTokensUsed: tokens,
        monthlySpendCapUsd: DEFAULT_MONTHLY_SPEND_CAP_USD,
        currentMonthSpendUsd: costUsd,
      },
      update: {
        currentMonthTokensUsed: { increment: tokens },
        currentMonthSpendUsd: { increment: costUsd },
      },
    });
  } catch (err) {
    logger.debug(
      { err, tenantId },
      "[TenantBudget] AITenantBudget DB upsert skipped or failed (table may be pending migration)",
    );
  }
}

/**
 * Resets tenant budget in Redis and in-memory.
 */
export async function resetTenantBudget(tenantId: string): Promise<void> {
  const monthKey = getCurrentMonthKey();
  const tokensKey = getTokensRedisKey(tenantId, monthKey);
  const spendKey = getSpendRedisKey(tenantId, monthKey);
  const resetAtKey = getResetAtRedisKey(tenantId, monthKey);

  inMemoryTokenUsage.delete(tokensKey);
  inMemorySpendUsage.delete(spendKey);

  // Clear rate limits
  for (const key of inMemoryRateLimits.keys()) {
    if (key.includes(tenantId)) {
      inMemoryRateLimits.delete(key);
    }
  }

  if (isRedisReady()) {
    try {
      await Promise.all([
        redis.del(tokensKey),
        redis.del(spendKey),
        redis.del(resetAtKey),
      ]);
    } catch {
      // ignore
    }
  }
}
