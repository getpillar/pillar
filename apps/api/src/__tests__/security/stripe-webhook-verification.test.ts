/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from "node:crypto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import sensible from "@fastify/sensible";
import { envSchema } from "@pillar/config";
import { prisma } from "@pillar/database";
import { billingWebhookRoutes } from "@/modules/billing/routes/billing-webhook.routes.js";
import * as BillingWebhookService from "@/modules/billing/services/billing-webhook.service.js";

const { mockStripeConfig } = vi.hoisted(() => ({
  mockStripeConfig: {
    secretKey: "sk_test_mock_secret_key",
    webhookSecret: "whsec_valid_cryptographic_test_key_1234567890",
    proPriceId: "price_pro_monthly",
    enterprisePriceId: "price_enterprise_monthly",
    isConfigured: true,
  },
}));

vi.mock("@pillar/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pillar/config")>();
  return {
    ...actual,
    stripeConfig: mockStripeConfig,
  };
});

vi.mock("@pillar/database", () => ({
  prisma: {
    subscription: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
    },
    tenant: {
      findUnique: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
    },
    tenantMembership: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    notification: {
      createMany: vi.fn(),
    },
  },
  tenantContext: {
    run: vi.fn((_ctx: any, callback: () => any) => callback()),
  },
  withSystemRlsBypass: vi.fn((callback: () => any) => callback()),
}));

vi.mock("@/common/redis.js", () => ({
  redis: {
    set: vi.fn().mockResolvedValue("OK"),
  },
}));

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue({ queued: true }),
}));

describe("Security: Stripe Webhook Cryptographic Verification & Fail-Closed Guard (Bug 3)", () => {
  const validSecret = "whsec_valid_cryptographic_test_key_1234567890";
  const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  } as any;

  function generateStripeSignature(
    rawBody: string,
    secret = validSecret,
    timestamp = Math.floor(Date.now() / 1000),
  ): string {
    const payload = `${timestamp}.${rawBody}`;
    const hash = crypto
      .createHmac("sha256", secret)
      .update(payload, "utf8")
      .digest("hex");
    return `t=${timestamp},v1=${hash}`;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockStripeConfig.webhookSecret = validSecret;
  });

  const buildApp = async () => {
    const app = Fastify();
    await app.register(sensible);

    // Register rawBody support for webhook verification
    app.addContentTypeParser(
      "application/json",
      { parseAs: "string" },
      (req, body, done) => {
        (req as any).rawBody = body;
        try {
          done(null, JSON.parse(body as string));
        } catch (err: any) {
          done(err, undefined);
        }
      },
    );

    await app.register(billingWebhookRoutes, { prefix: "/api/v1/billing" });
    return app;
  };

  describe("Fail-Closed Behavior on Missing or Placeholder Webhook Secret", () => {
    it("FAILS CLOSED with UNAUTHORIZED when webhookSecret is undefined", async () => {
      mockStripeConfig.webhookSecret = undefined as any;

      const rawBody = JSON.stringify({
        id: "evt_spoof_attempt",
        type: "checkout.session.completed",
        data: {
          object: {
            metadata: { tenantId: "tenant-attacker", targetTier: "ENTERPRISE" },
          },
        },
      });

      await expect(
        BillingWebhookService.processStripeWebhook({
          signature: "t=12345,v1=fakesig",
          rawBody,
          logger: mockLogger,
        }),
      ).rejects.toThrow("UNAUTHORIZED");

      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining("Failing closed"),
      );
      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
    });

    it("FAILS CLOSED with UNAUTHORIZED when webhookSecret is a placeholder", async () => {
      mockStripeConfig.webhookSecret = "whsec_placeholder_stripe_key";

      const rawBody = JSON.stringify({
        id: "evt_spoof_placeholder",
        type: "checkout.session.completed",
        data: {
          object: {
            metadata: { tenantId: "tenant-attacker", targetTier: "ENTERPRISE" },
          },
        },
      });

      await expect(
        BillingWebhookService.processStripeWebhook({
          signature: "t=12345,v1=fakesig",
          rawBody,
          logger: mockLogger,
        }),
      ).rejects.toThrow("UNAUTHORIZED");

      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining("Failing closed"),
      );
      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
    });

    it("returns HTTP 401 Unauthorized via the route when webhookSecret contains placeholder", async () => {
      mockStripeConfig.webhookSecret = "placeholder_secret";
      const app = await buildApp();

      const payload = JSON.stringify({
        id: "evt_route_spoof",
        type: "checkout.session.completed",
        data: { object: {} },
      });

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/billing/webhook",
        headers: {
          "content-type": "application/json",
          "stripe-signature": "t=12345,v1=fakesig",
        },
        payload,
      });

      expect(res.statusCode).toBe(401);
      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
    });
  });

  describe("Cryptographic Signature Verification & Replay Protection", () => {
    it("REJECTS forged payload with mismatched HMAC digest", async () => {
      const rawBody = JSON.stringify({
        id: "evt_attacker_payload",
        type: "checkout.session.completed",
        data: {
          object: {
            metadata: { tenantId: "victim-tenant", targetTier: "ENTERPRISE" },
          },
        },
      });

      // Signature computed with a different secret
      const invalidSignature = generateStripeSignature(
        rawBody,
        "whsec_attacker_controlled_secret_xyz",
      );

      await expect(
        BillingWebhookService.processStripeWebhook({
          signature: invalidSignature,
          rawBody,
          logger: mockLogger,
        }),
      ).rejects.toThrow("UNAUTHORIZED");

      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining("Invalid Stripe signature"),
      );
      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
    });

    it("REJECTS tampered payload where body does not match the signature digest", async () => {
      const originalBody = JSON.stringify({
        id: "evt_legit_starter",
        type: "checkout.session.completed",
        data: {
          object: { metadata: { tenantId: "tenant-1", targetTier: "STARTER" } },
        },
      });
      const signature = generateStripeSignature(originalBody);

      // Tampered payload attempting to elevate to ENTERPRISE
      const tamperedBody = JSON.stringify({
        id: "evt_legit_starter",
        type: "checkout.session.completed",
        data: {
          object: {
            metadata: { tenantId: "tenant-1", targetTier: "ENTERPRISE" },
          },
        },
      });

      await expect(
        BillingWebhookService.processStripeWebhook({
          signature,
          rawBody: tamperedBody,
          logger: mockLogger,
        }),
      ).rejects.toThrow("UNAUTHORIZED");

      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
    });

    it("REJECTS replay attacks with timestamps outside tolerance window (>300s)", async () => {
      const rawBody = JSON.stringify({
        id: "evt_replayed_session",
        type: "checkout.session.completed",
        data: { object: {} },
      });

      // Timestamp 10 minutes (600s) in the past
      const expiredTimestamp = Math.floor(Date.now() / 1000) - 600;
      const expiredSignature = generateStripeSignature(
        rawBody,
        validSecret,
        expiredTimestamp,
      );

      await expect(
        BillingWebhookService.processStripeWebhook({
          signature: expiredSignature,
          rawBody,
          logger: mockLogger,
        }),
      ).rejects.toThrow("UNAUTHORIZED");

      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
    });

    it("ACCEPTS and processes legitimate webhook with valid signature and secret", async () => {
      const rawBody = JSON.stringify({
        id: "evt_legit_upgrade",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_valid_123",
            customer: "cus_valid_999",
            subscription: "sub_valid_777",
            metadata: {
              tenantId: "tenant-legit",
              targetTier: "ENTERPRISE",
            },
          },
        },
      });
      const validSignature = generateStripeSignature(rawBody);

      const result = await BillingWebhookService.processStripeWebhook({
        signature: validSignature,
        rawBody,
        logger: mockLogger,
      });

      expect(result).toEqual({ received: true });
      expect(prisma.subscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId: "tenant-legit" },
          update: expect.objectContaining({
            stripeSubscriptionId: "sub_valid_777",
            planTier: "ENTERPRISE",
            seatLimit: 9999,
          }),
        }),
      );
    });
  });

  describe("Environment Configuration Hardening (packages/config/src/env.ts)", () => {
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

    it("REJECTS production environment when STRIPE_SECRET_KEY is provided but STRIPE_WEBHOOK_SECRET is missing", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        STRIPE_SECRET_KEY: "sk_live_valid_prod_key_123",
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const stripeIssue = result.error.issues.find((i) =>
          i.path.includes("STRIPE_WEBHOOK_SECRET"),
        );
        expect(stripeIssue).toBeDefined();
        expect(stripeIssue?.message).toContain(
          "STRIPE_WEBHOOK_SECRET is required in production and staging when Stripe is enabled",
        );
      }
    });

    it("REJECTS production environment when STRIPE_WEBHOOK_SECRET is a placeholder or default", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        STRIPE_SECRET_KEY: "sk_live_valid_prod_key_123",
        STRIPE_WEBHOOK_SECRET: "whsec_placeholder_secret_key",
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const stripeIssue = result.error.issues.find((i) =>
          i.path.includes("STRIPE_WEBHOOK_SECRET"),
        );
        expect(stripeIssue).toBeDefined();
        expect(stripeIssue?.message).toContain(
          "STRIPE_WEBHOOK_SECRET cannot use placeholder or default values in production and staging",
        );
      }
    });

    it("ACCEPTS production environment when both Stripe keys are properly configured", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        STRIPE_SECRET_KEY: "sk_live_valid_prod_key_123",
        STRIPE_WEBHOOK_SECRET:
          "whsec_valid_cryptographic_production_secret_999",
      });

      expect(result.success).toBe(true);
    });

    it("ACCEPTS production environment when Stripe is not enabled (no keys set)", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
      });

      expect(result.success).toBe(true);
    });
  });
});
