import { describe, it, expect, vi, beforeEach } from "vitest";

const hoisted = vi.hoisted(() => ({
  mockServerConfig: {
    nodeEnv: "production",
    port: 4000,
    host: "0.0.0.0",
    corsOrigin: ["https://app.pillar.build"],
    maxBodySize: 5242880,
    frontendUrl: "https://app.pillar.build",
    trustedProxies: false as string[] | false,
    isDev: false,
    isProd: true,
    isStaging: false,
    isTest: false,
  },
  mockStripeConfig: {
    billingEnabled: true,
    secretKey: undefined as string | undefined,
    webhookSecret: undefined as string | undefined,
    proPriceId: "price_pro_monthly",
    enterprisePriceId: "price_enterprise_monthly",
    isConfigured: false,
  },
  mockPrisma: {
    subscription: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    tenant: {
      findUnique: vi.fn(),
    },
    tenantMembership: {
      count: vi.fn(),
    },
    planEntitlement: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@pillar/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pillar/config")>();
  return {
    ...actual,
    serverConfig: hoisted.mockServerConfig,
    stripeConfig: hoisted.mockStripeConfig,
  };
});

vi.mock("@pillar/database", () => ({
  prisma: hoisted.mockPrisma,
}));

vi.mock("@/plugins/entitlement.plugin.js", () => ({
  invalidateTenantEntitlementsCache: vi.fn().mockResolvedValue(undefined),
}));

import { envSchema } from "@pillar/config";
import * as BillingService from "@/modules/billing/services/billing.service.js";
import { PlanTier, SubscriptionStatus } from "@pillar/shared";

const BASE_PROD_ENV = {
  NODE_ENV: "production",
  JWT_SECRET: "super-secure-production-jwt-secret-key-12345",
  COOKIE_SECRET: "distinct-cookie-secret-for-production-min-32-chars",
  DATABASE_URL: "postgresql://user:pass@localhost:5432/pillar_prod",
  REDIS_URL: "redis://localhost:6379",
  ENCRYPTION_KEY:
    "2fd1f1027d66eb81875521ded6a7d4334441d59e2d0108e32285941466282f34",
  S3_BUCKET: "pillar-prod-storage",
};

describe("INV-01: Stripe Billing Fail-Closed Validation & Runtime Guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.mockServerConfig.isProd = true;
    hoisted.mockServerConfig.isStaging = false;
    hoisted.mockServerConfig.isTest = false;
    hoisted.mockStripeConfig.secretKey = undefined;
    hoisted.mockStripeConfig.webhookSecret = undefined;
  });

  describe("packages/config envSchema billing enforcement", () => {
    it("rejects production startup when BILLING_ENABLED=true and STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET are missing", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        BILLING_ENABLED: "true",
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(
          result.error.issues.some((i) => i.path.includes("STRIPE_SECRET_KEY")),
        ).toBe(true);
        expect(
          result.error.issues.some((i) =>
            i.path.includes("STRIPE_WEBHOOK_SECRET"),
          ),
        ).toBe(true);
      }
    });

    it("rejects staging startup when BILLING_ENABLED=true and STRIPE_SECRET_KEY uses a mock or placeholder value", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        NODE_ENV: "staging",
        BILLING_ENABLED: "true",
        STRIPE_SECRET_KEY: "sk_test_placeholder_key_for_dev",
        STRIPE_WEBHOOK_SECRET: "whsec_valid_cryptographic_staging_secret_999",
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(
          result.error.issues.some((i) => i.path.includes("STRIPE_SECRET_KEY")),
        ).toBe(true);
      }
    });

    it("accepts production startup when BILLING_ENABLED=true with valid live Stripe keys", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        BILLING_ENABLED: "true",
        STRIPE_SECRET_KEY: "sk_live_51RealProductionKey999",
        STRIPE_WEBHOOK_SECRET: "whsec_real_cryptographic_prod_secret_999",
      });
      expect(result.success).toBe(true);
    });
  });

  describe("billing.service.ts fail-closed behavior in production/staging", () => {
    it("throws 503 BILLING_NOT_CONFIGURED instead of generating cus_mock_ customer", async () => {
      hoisted.mockPrisma.subscription.findUnique.mockResolvedValue(null);
      hoisted.mockPrisma.tenant.findUnique.mockResolvedValue({
        id: "t1",
        name: "Acme Corp",
      });

      await expect(
        BillingService.getOrCreateStripeCustomer("tenant-1", "a@acme.com"),
      ).rejects.toMatchObject({
        code: "BILLING_NOT_CONFIGURED",
        statusCode: 503,
      });
      expect(hoisted.mockPrisma.subscription.upsert).not.toHaveBeenCalled();
    });

    it("throws 503 BILLING_NOT_CONFIGURED on checkout, portal, cancellation, and invoices in production when Stripe is unconfigured", async () => {
      hoisted.mockPrisma.subscription.findUnique.mockResolvedValue({
        tenantId: "tenant-1",
        stripeCustomerId: "cus_existing_123",
        stripeSubscriptionId: "sub_existing_123",
        planTier: PlanTier.ENTERPRISE,
        status: SubscriptionStatus.ACTIVE,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(),
      });

      await expect(
        BillingService.createPortalSession({ tenantId: "tenant-1" }),
      ).rejects.toMatchObject({
        code: "BILLING_NOT_CONFIGURED",
        statusCode: 503,
      });

      await expect(
        BillingService.getTenantInvoices("tenant-1"),
      ).rejects.toMatchObject({
        code: "BILLING_NOT_CONFIGURED",
        statusCode: 503,
      });

      await expect(
        BillingService.cancelSubscriptionAtPeriodEnd("tenant-1"),
      ).rejects.toMatchObject({
        code: "BILLING_NOT_CONFIGURED",
        statusCode: 503,
      });

      await expect(
        BillingService.resumeSubscription("tenant-1"),
      ).rejects.toMatchObject({
        code: "BILLING_NOT_CONFIGURED",
        statusCode: 503,
      });

      hoisted.mockPrisma.subscription.findUnique.mockResolvedValue({
        tenantId: "tenant-1",
        stripeCustomerId: "cus_existing_123",
        stripeSubscriptionId: null,
        planTier: PlanTier.STARTER,
        status: SubscriptionStatus.TRIALING,
      });
      await expect(
        BillingService.createCheckoutSession({
          tenantId: "tenant-1",
          userId: "user-1",
          input: { targetTier: PlanTier.ENTERPRISE },
        }),
      ).rejects.toMatchObject({
        code: "BILLING_NOT_CONFIGURED",
        statusCode: 503,
      });
    });

    it("also fails closed in staging when Stripe key is placeholder", async () => {
      hoisted.mockServerConfig.isProd = false;
      hoisted.mockServerConfig.isStaging = true;
      hoisted.mockStripeConfig.secretKey = "sk_test_placeholder_key";

      hoisted.mockPrisma.subscription.findUnique.mockResolvedValue(null);
      await expect(
        BillingService.getTenantSubscription("tenant-staging-1"),
      ).rejects.toMatchObject({
        code: "BILLING_NOT_CONFIGURED",
        statusCode: 503,
      });
    });
  });
});
