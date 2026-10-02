import { redis } from "./redis.js";
import { pillarAIConfig } from "@pillar/config";
import { logger } from "./logger.js";

const KEY_TTL_SECONDS = 120; // Safety TTL to prevent deadlocks if worker crashes mid-execution

const inMemoryConcurrency = new Map<string, number>();

let forceRedisReadyForTesting: boolean | null = null;

export function clearTenantConcurrencyForTesting(): void {
  inMemoryConcurrency.clear();
  forceRedisReadyForTesting = null;
}

export function setRedisReadyForTesting(ready: boolean | null): void {
  forceRedisReadyForTesting = ready;
}

function isRedisReady(): boolean {
  if (forceRedisReadyForTesting !== null) {
    return forceRedisReadyForTesting;
  }
  return redis.status === "ready";
}

export function getTenantConcurrencyKey(tenantId: string): string {
  return `pillar-ai:tenant-concurrency:${tenantId}`;
}

export async function acquireTenantConcurrency(
  tenantId: string,
): Promise<boolean> {
  if (!tenantId) {
    return true; // Unscoped/system jobs skip tenant concurrency limit
  }

  const limit = pillarAIConfig.maxConcurrentPerTenant || 5;
  const key = getTenantConcurrencyKey(tenantId);

  if (isRedisReady()) {
    try {
      const current = await redis.incr(key);
      if (current === 1) {
        await redis.expire(key, KEY_TTL_SECONDS);
      }

      if (current > limit) {
        await redis.decr(key);
        logger.warn(
          { tenantId, current: current - 1, limit },
          "[PillarAI Concurrency] Tenant concurrency limit reached, job will be delayed",
        );
        return false;
      }

      return true;
    } catch (err) {
      logger.error(
        { err, tenantId },
        "[PillarAI Concurrency] Redis error acquiring tenant concurrency; falling back to in-memory",
      );
    }
  }

  // In-memory fallback
  const current = (inMemoryConcurrency.get(tenantId) || 0) + 1;
  if (current > limit) {
    logger.warn(
      { tenantId, current: current - 1, limit },
      "[PillarAI Concurrency] In-memory tenant concurrency limit reached",
    );
    return false;
  }

  inMemoryConcurrency.set(tenantId, current);
  return true;
}

export async function releaseTenantConcurrency(
  tenantId: string,
): Promise<void> {
  if (!tenantId) return;

  const key = getTenantConcurrencyKey(tenantId);

  if (isRedisReady()) {
    try {
      const current = await redis.decr(key);
      if (current <= 0) {
        await redis.del(key);
      }
    } catch (err) {
      logger.error(
        { err, tenantId },
        "[PillarAI Concurrency] Redis error releasing tenant concurrency",
      );
    }
  }

  // In-memory cleanup
  const current = (inMemoryConcurrency.get(tenantId) || 1) - 1;
  if (current <= 0) {
    inMemoryConcurrency.delete(tenantId);
  } else {
    inMemoryConcurrency.set(tenantId, current);
  }
}
