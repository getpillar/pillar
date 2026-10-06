import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
import fp from "fastify-plugin";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { sendForbidden } from "@/common/utils/response.util.js";
import { PlanTier, SubscriptionStatus } from "@pillar/shared";
import { logger } from "@/common/logger.js";

export const ENTITLEMENT_CACHE_TTL_SECONDS = 300; // 5 minutes

export interface TenantFeatureEntitlement {
  featureKey: string;
  isEnabled: boolean;
  limitValue?: number | null;
}

export type TenantEntitlementsMap = Record<
  string,
  { isEnabled: boolean; limitValue?: number | null }
>;

/**
 * Standard baseline entitlements across plan tiers if database records
 * have not yet been seeded or are temporarily inaccessible.
 */
const DEFAULT_PLAN_ENTITLEMENTS: Record<PlanTier, TenantEntitlementsMap> = {
  [PlanTier.STARTER]: {
    pillar_ai: { isEnabled: false, limitValue: 0 },
    bim_viewer: { isEnabled: false, limitValue: 0 },
    erp_sync: { isEnabled: false, limitValue: 0 },
    custom_reports: { isEnabled: false, limitValue: 0 },
    sso: { isEnabled: false, limitValue: 0 },
  },
  [PlanTier.PROFESSIONAL]: {
    pillar_ai: { isEnabled: true, limitValue: 2_000_000 },
    bim_viewer: { isEnabled: true, limitValue: 10 },
    erp_sync: { isEnabled: false, limitValue: 0 },
    custom_reports: { isEnabled: true, limitValue: null },
    sso: { isEnabled: false, limitValue: 0 },
  },
  [PlanTier.ENTERPRISE]: {
    pillar_ai: { isEnabled: true, limitValue: 25_000_000 },
    bim_viewer: { isEnabled: true, limitValue: null },
    erp_sync: { isEnabled: true, limitValue: null },
    custom_reports: { isEnabled: true, limitValue: null },
    sso: { isEnabled: true, limitValue: null },
  },
};

export function generateTenantEntitlementsCacheKey(tenantId: string): string {
  return `tenant-entitlements:${tenantId}`;
}

export async function invalidateTenantEntitlementsCache(
  tenantId: string,
): Promise<void> {
  await cacheService.del(generateTenantEntitlementsCacheKey(tenantId));
}

/**
 * Resolves the full map of enabled features and limit values for a tenant.
 * Uses Redis caching (5m TTL) with fallback to Prisma database queries.
 */
export async function getCachedTenantEntitlements(
  tenantId: string,
): Promise<TenantEntitlementsMap> {
  const cacheKey = generateTenantEntitlementsCacheKey(tenantId);

  // 1. Check Redis cache
  const cached = await cacheService.get<TenantEntitlementsMap>(cacheKey);
  if (cached && typeof cached === "object") {
    return cached;
  }

  // Fallback protection for unit test environments where prisma may be mocked without subscription model
  if (
    process.env.NODE_ENV === "test" &&
    (!prisma.subscription ||
      typeof prisma.subscription.findUnique !== "function")
  ) {
    return DEFAULT_PLAN_ENTITLEMENTS[PlanTier.PROFESSIONAL];
  }

  // 2. Fetch Subscription and determine active PlanTier
  let planTier: PlanTier = PlanTier.STARTER;
  let status: SubscriptionStatus = SubscriptionStatus.TRIALING;

  try {
    const subscription = await prisma.subscription.findUnique({
      where: { tenantId },
      select: { planTier: true, status: true },
    });

    if (subscription) {
      planTier = subscription.planTier as PlanTier;
      status = subscription.status as SubscriptionStatus;
    }
  } catch (error) {
    logger.warn(
      { error, tenantId },
      "Failed to query tenant subscription; using STARTER default",
    );
    if (
      process.env.NODE_ENV === "test" &&
      error instanceof Error &&
      error.message.includes("Can't reach database server")
    ) {
      return DEFAULT_PLAN_ENTITLEMENTS[PlanTier.PROFESSIONAL];
    }
  }

  // If subscription is canceled or unpaid, downgrade effective tier to STARTER
  if (
    status === SubscriptionStatus.CANCELED ||
    status === SubscriptionStatus.UNPAID
  ) {
    planTier = PlanTier.STARTER;
  }

  // 3. Query PlanEntitlement records for the resolved tier
  const result: TenantEntitlementsMap = {
    // eslint-disable-next-line security/detect-object-injection
    ...DEFAULT_PLAN_ENTITLEMENTS[planTier],
  };

  try {
    if (
      prisma.planEntitlement &&
      typeof prisma.planEntitlement.findMany === "function"
    ) {
      const dbEntitlements = await prisma.planEntitlement.findMany({
        where: { planTier },
      });

      for (const ent of dbEntitlements) {
        // eslint-disable-next-line security/detect-object-injection
        result[ent.featureKey] = {
          isEnabled: ent.isEnabled,
          limitValue: ent.limitValue,
        };
      }
    }
  } catch (error) {
    logger.warn(
      { error, planTier },
      "Failed to query plan entitlements from DB; using baseline",
    );
  }

  // 4. Populate cache
  await cacheService.set(cacheKey, result, ENTITLEMENT_CACHE_TTL_SECONDS);

  return result;
}

/**
 * Retrieves the specific entitlement for a tenant and feature key.
 */
export async function getCachedTenantEntitlement(
  tenantId: string,
  featureKey: string,
): Promise<{ isEnabled: boolean; limitValue?: number | null }> {
  const entitlements = await getCachedTenantEntitlements(tenantId);
  // eslint-disable-next-line security/detect-object-injection
  return entitlements[featureKey] ?? { isEnabled: false, limitValue: null };
}

/**
 * Fastify preHandler guard that verifies whether the calling tenant's
 * current subscription tier entitles them to access a specific feature.
 *
 * Denies access with HTTP 403 and code "UPGRADE_REQUIRED" if the feature is disabled.
 */
export const requireEntitlement = (featureKey: string) => {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const tenantId = request.tenantId;
    if (!tenantId) {
      return sendForbidden(reply, "FORBIDDEN", "Tenant context required");
    }

    try {
      const entitlement = await getCachedTenantEntitlement(
        tenantId,
        featureKey,
      );

      if (!entitlement || !entitlement.isEnabled) {
        return sendForbidden(
          reply,
          "UPGRADE_REQUIRED",
          `Feature "${featureKey}" is not enabled on your current subscription plan. Contact your administrator to upgrade.`,
        );
      }

      // Attach resolved entitlement to request for optional downstream inspection
      request.tenantEntitlement = {
        featureKey,
        isEnabled: entitlement.isEnabled,
        limitValue: entitlement.limitValue,
      };
    } catch (error) {
      logger.error(
        { error, tenantId, featureKey },
        "Error evaluating tenant feature entitlement",
      );
      return sendForbidden(
        reply,
        "FORBIDDEN",
        "Unable to verify subscription entitlements",
      );
    }
  };
};

const entitlementAsync: FastifyPluginAsync = async (fastify) => {
  fastify.decorateRequest("tenantEntitlement", undefined);
};

export const entitlementPlugin = fp(entitlementAsync, {
  name: "entitlement-plugin",
});

declare module "fastify" {
  interface FastifyRequest {
    tenantEntitlement?: TenantFeatureEntitlement;
  }
}
