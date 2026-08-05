import { redis } from "./redis.js";
import { pillarAIConfig } from "@pillar/config";
import { logger } from "./logger.js";

const KEY_TTL_SECONDS = 120; // Safety TTL to prevent deadlocks if worker crashes mid-execution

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

  try {
    const current = await redis.incr(key);
    // Ensure TTL is set on key creation to prevent lingering keys if process crashes
    if (current === 1) {
      await redis.expire(key, KEY_TTL_SECONDS);
    }

    if (current > limit) {
      // Revert counter increment since threshold was exceeded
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
      "[PillarAI Concurrency] Redis error acquiring tenant concurrency; bypassing limit",
    );
    return true; // Graceful fallback: allow job processing if Redis fails
  }
}

export async function releaseTenantConcurrency(
  tenantId: string,
): Promise<void> {
  if (!tenantId) return;

  const key = getTenantConcurrencyKey(tenantId);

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
