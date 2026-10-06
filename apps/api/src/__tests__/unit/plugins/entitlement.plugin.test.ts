/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  requireEntitlement,
  getCachedTenantEntitlement,
  getCachedTenantEntitlements,
  invalidateTenantEntitlementsCache,
  generateTenantEntitlementsCacheKey,
} from "@/plugins/entitlement.plugin.js";
import { PlanTier, SubscriptionStatus } from "@pillar/shared";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    subscription: {
      findUnique: vi.fn(),
    },
    planEntitlement: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
  },
}));

describe("entitlement.plugin (Track 2 - 2.3)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const buildTestApp = async (featureKey: string) => {
    const app = Fastify();
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("tenantEntitlement", undefined);

    app.get(
      "/gated-feature",
      { preHandler: [requireEntitlement(featureKey)] },
      async (req) => ({
        success: true,
        entitlement: req.tenantEntitlement,
      }),
    );

    return app;
  };

  describe("requireEntitlement guard", () => {
    it("rejects with 403 when tenantId is missing", async () => {
      const app = await buildTestApp("pillar_ai");

      const res = await app.inject({
        method: "GET",
        url: "/gated-feature",
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("FORBIDDEN");
      expect(body.error.message).toBe("Tenant context required");
    });

    it("rejects with 403 UPGRADE_REQUIRED when tenant has default STARTER tier and feature is disabled", async () => {
      vi.mocked(cacheService.get).mockResolvedValueOnce(null);
      vi.mocked(prisma.subscription.findUnique).mockResolvedValueOnce({
        planTier: PlanTier.STARTER,
        status: SubscriptionStatus.ACTIVE,
      } as any);
      vi.mocked(prisma.planEntitlement.findMany).mockResolvedValueOnce([
        {
          planTier: PlanTier.STARTER,
          featureKey: "pillar_ai",
          isEnabled: false,
          limitValue: 0,
        },
      ] as any);

      const app = await buildTestApp("pillar_ai");
      app.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
      });

      const res = await app.inject({
        method: "GET",
        url: "/gated-feature",
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("UPGRADE_REQUIRED");
      expect(body.error.message).toContain(
        'Feature "pillar_ai" is not enabled on your current subscription plan',
      );
    });

    it("allows request and populates tenantEntitlement when tenant is on PROFESSIONAL tier with feature enabled", async () => {
      vi.mocked(cacheService.get).mockResolvedValueOnce(null);
      vi.mocked(prisma.subscription.findUnique).mockResolvedValueOnce({
        planTier: PlanTier.PROFESSIONAL,
        status: SubscriptionStatus.ACTIVE,
      } as any);
      vi.mocked(prisma.planEntitlement.findMany).mockResolvedValueOnce([
        {
          planTier: PlanTier.PROFESSIONAL,
          featureKey: "pillar_ai",
          isEnabled: true,
          limitValue: 2_000_000,
        },
      ] as any);

      const app = await buildTestApp("pillar_ai");
      app.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
      });

      const res = await app.inject({
        method: "GET",
        url: "/gated-feature",
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.entitlement).toEqual({
        featureKey: "pillar_ai",
        isEnabled: true,
        limitValue: 2_000_000,
      });
    });

    it("rejects with 403 UPGRADE_REQUIRED when tenant is on PROFESSIONAL tier but requests ENTERPRISE-only feature erp_sync", async () => {
      vi.mocked(cacheService.get).mockResolvedValueOnce(null);
      vi.mocked(prisma.subscription.findUnique).mockResolvedValueOnce({
        planTier: PlanTier.PROFESSIONAL,
        status: SubscriptionStatus.ACTIVE,
      } as any);
      vi.mocked(prisma.planEntitlement.findMany).mockResolvedValueOnce([
        {
          planTier: PlanTier.PROFESSIONAL,
          featureKey: "erp_sync",
          isEnabled: false,
          limitValue: 0,
        },
      ] as any);

      const app = await buildTestApp("erp_sync");
      app.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
      });

      const res = await app.inject({
        method: "GET",
        url: "/gated-feature",
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("UPGRADE_REQUIRED");
      expect(body.error.message).toContain(
        'Feature "erp_sync" is not enabled on your current subscription plan',
      );
    });

    it("allows request when tenant is on ENTERPRISE tier with erp_sync enabled", async () => {
      vi.mocked(cacheService.get).mockResolvedValueOnce(null);
      vi.mocked(prisma.subscription.findUnique).mockResolvedValueOnce({
        planTier: PlanTier.ENTERPRISE,
        status: SubscriptionStatus.ACTIVE,
      } as any);
      vi.mocked(prisma.planEntitlement.findMany).mockResolvedValueOnce([
        {
          planTier: PlanTier.ENTERPRISE,
          featureKey: "erp_sync",
          isEnabled: true,
          limitValue: null,
        },
      ] as any);

      const app = await buildTestApp("erp_sync");
      app.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
      });

      const res = await app.inject({
        method: "GET",
        url: "/gated-feature",
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.entitlement).toEqual({
        featureKey: "erp_sync",
        isEnabled: true,
        limitValue: null,
      });
    });

    it("downgrades to STARTER entitlements when subscription status is CANCELED", async () => {
      vi.mocked(cacheService.get).mockResolvedValueOnce(null);
      vi.mocked(prisma.subscription.findUnique).mockResolvedValueOnce({
        planTier: PlanTier.PROFESSIONAL,
        status: SubscriptionStatus.CANCELED,
      } as any);
      vi.mocked(prisma.planEntitlement.findMany).mockResolvedValueOnce([
        {
          planTier: PlanTier.STARTER,
          featureKey: "pillar_ai",
          isEnabled: false,
          limitValue: 0,
        },
      ] as any);

      const app = await buildTestApp("pillar_ai");
      app.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
      });

      const res = await app.inject({
        method: "GET",
        url: "/gated-feature",
      });

      expect(res.statusCode).toBe(403);
      const body = res.json();
      expect(body.error.code).toBe("UPGRADE_REQUIRED");
    });
  });

  describe("Caching & Invalidation", () => {
    it("returns cached entitlements without querying Prisma when cache hits", async () => {
      const cachedMap = {
        pillar_ai: { isEnabled: true, limitValue: 2_000_000 },
        bim_viewer: { isEnabled: true, limitValue: 10 },
      };
      vi.mocked(cacheService.get).mockResolvedValueOnce(cachedMap);

      const entitlements = await getCachedTenantEntitlements(tenantId);

      expect(entitlements).toEqual(cachedMap);
      expect(prisma.subscription.findUnique).not.toHaveBeenCalled();
      expect(prisma.planEntitlement.findMany).not.toHaveBeenCalled();
    });

    it("populates Redis cache with 300s TTL on cache miss", async () => {
      vi.mocked(cacheService.get).mockResolvedValueOnce(null);
      vi.mocked(prisma.subscription.findUnique).mockResolvedValueOnce({
        planTier: PlanTier.PROFESSIONAL,
        status: SubscriptionStatus.ACTIVE,
      } as any);
      vi.mocked(prisma.planEntitlement.findMany).mockResolvedValueOnce([
        {
          planTier: PlanTier.PROFESSIONAL,
          featureKey: "pillar_ai",
          isEnabled: true,
          limitValue: 2_000_000,
        },
      ] as any);

      await getCachedTenantEntitlement(tenantId, "pillar_ai");

      expect(cacheService.set).toHaveBeenCalledWith(
        generateTenantEntitlementsCacheKey(tenantId),
        expect.objectContaining({
          pillar_ai: { isEnabled: true, limitValue: 2_000_000 },
        }),
        300,
      );
    });

    it("invalidates cache key via invalidateTenantEntitlementsCache", async () => {
      await invalidateTenantEntitlementsCache(tenantId);

      expect(cacheService.del).toHaveBeenCalledWith(
        generateTenantEntitlementsCacheKey(tenantId),
      );
    });
  });
});
