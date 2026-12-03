/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from "node:crypto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PlanTier, SubscriptionStatus, Role } from "@pillar/shared";
import { prisma } from "@pillar/database";
import { redis } from "@/common/redis.js";
import { notifyUsers } from "@/common/integrations/notifications.js";
import * as BillingService from "@/modules/billing/services/billing.service.js";
import * as BillingWebhookService from "@/modules/billing/services/billing-webhook.service.js";
import { verifyStripeSignature } from "@/modules/billing/services/billing-webhook.service.js";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      tenant: {
        findUnique: vi.fn(),
      },
      user: {
        findUnique: vi.fn(),
      },
      subscription: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        upsert: vi.fn(),
      },
      tenantMembership: {
        count: vi.fn(),
        findMany: vi.fn(),
      },
      planEntitlement: {
        findMany: vi.fn(),
      },
      notification: {
        createMany: vi.fn(),
      },
    },
    tenantContext: {
      run: vi.fn((_ctx: any, callback: () => any) => callback()),
    },
    withSystemRlsBypass: vi.fn((callback: () => any) => callback()),
  };
});

vi.mock("@pillar/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pillar/config")>();
  return {
    ...actual,
    stripeConfig: {
      secretKey: "sk_test_placeholder_key",
      webhookSecret: "whsec_test_secret_key_12345",
      proPriceId: "price_pro_monthly",
      enterprisePriceId: "price_ent_monthly",
    },
    serverConfig: {
      frontendUrl: "http://localhost:3000",
      isTest: true,
      isDev: false,
    },
  };
});

vi.mock("@/common/redis.js", () => ({
  redis: {
    set: vi.fn().mockResolvedValue("OK"),
  },
}));

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue({ queued: true }),
}));

describe("Track 2.2: Stripe Billing Integration & Webhook Handler", () => {
  const testSecret = "whsec_test_secret_key_12345";
  const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  } as any;

  function generateValidStripeSignature(
    rawBody: string,
    secret = testSecret,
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
  });

  describe("Stripe Webhook Signature Verification (HMAC-SHA256 & Replay Protection)", () => {
    it("should return true for a freshly signed payload with valid secret", () => {
      const body = JSON.stringify({ id: "evt_123", type: "test" });
      const signature = generateValidStripeSignature(body);
      const isValid = verifyStripeSignature(body, signature, testSecret);
      expect(isValid).toBe(true);
    });

    it("should return false if payload was tampered with", () => {
      const originalBody = JSON.stringify({ id: "evt_123", type: "test" });
      const tamperedBody = JSON.stringify({ id: "evt_123", type: "tampered" });
      const signature = generateValidStripeSignature(originalBody);
      const isValid = verifyStripeSignature(
        tamperedBody,
        signature,
        testSecret,
      );
      expect(isValid).toBe(false);
    });

    it("should reject expired timestamps beyond 300s drift (replay protection)", () => {
      const body = JSON.stringify({ id: "evt_123", type: "test" });
      const expiredTimestamp = Math.floor(Date.now() / 1000) - 305; // 305 seconds ago
      const signature = generateValidStripeSignature(
        body,
        testSecret,
        expiredTimestamp,
      );
      const isValid = verifyStripeSignature(body, signature, testSecret);
      expect(isValid).toBe(false);
    });

    it("should reject future timestamps beyond 300s clock drift", () => {
      const body = JSON.stringify({ id: "evt_123", type: "test" });
      const futureTimestamp = Math.floor(Date.now() / 1000) + 310;
      const signature = generateValidStripeSignature(
        body,
        testSecret,
        futureTimestamp,
      );
      const isValid = verifyStripeSignature(body, signature, testSecret);
      expect(isValid).toBe(false);
    });

    it("should return false for invalid signature hash or wrong secret", () => {
      const body = JSON.stringify({ id: "evt_123", type: "test" });
      const signature = generateValidStripeSignature(
        body,
        "wrong_secret_key_999",
      );
      const isValid = verifyStripeSignature(body, signature, testSecret);
      expect(isValid).toBe(false);
    });

    it("should return false if signature header format is malformed", () => {
      const body = JSON.stringify({ id: "evt_123" });
      expect(verifyStripeSignature(body, "malformed_header", testSecret)).toBe(
        false,
      );
      expect(verifyStripeSignature(body, "", testSecret)).toBe(false);
    });
  });

  describe("Billing Service: Customer, Checkout & Portal Sessions", () => {
    it("should get or create customer and initialize starter subscription if absent", async () => {
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue(null);
      vi.mocked(prisma.tenant.findUnique).mockResolvedValue({
        id: "tenant-uuid-1",
        name: "Acme Corp",
      } as any);

      const customerId = await BillingService.getOrCreateStripeCustomer(
        "tenant-uuid-1",
        "owner@acme.com",
        "Alice Admin",
      );

      expect(customerId).toContain("cus_mock_");
      expect(prisma.subscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId: "tenant-uuid-1" },
          create: expect.objectContaining({
            tenantId: "tenant-uuid-1",
            planTier: PlanTier.STARTER,
            seatLimit: 3,
          }),
        }),
      );
    });

    it("should generate checkout session for Starter -> Pro upgrade", async () => {
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
        id: "sub-1",
        tenantId: "tenant-uuid-1",
        stripeCustomerId: "cus_existing_123",
      } as any);

      const response = await BillingService.createCheckoutSession({
        tenantId: "tenant-uuid-1",
        userId: "user-1",
        input: {
          targetTier: "PROFESSIONAL",
        },
      });

      expect(response.checkoutUrl).toBeDefined();
      expect(response.sessionId).toBeDefined();
    });

    it("should generate customer portal session", async () => {
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
        id: "sub-1",
        tenantId: "tenant-uuid-1",
        stripeCustomerId: "cus_existing_123",
      } as any);

      const response = await BillingService.createPortalSession({
        tenantId: "tenant-uuid-1",
      });

      expect(response.portalUrl).toBeDefined();
    });

    it("should retrieve tenant subscription summary with active seats and entitlements", async () => {
      const now = new Date();
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
        id: "sub-1",
        tenantId: "tenant-uuid-1",
        stripeCustomerId: "cus_123",
        planTier: PlanTier.PROFESSIONAL,
        status: SubscriptionStatus.ACTIVE,
        seatLimit: 15,
        cancelAtPeriodEnd: false,
        currentPeriodEnd: now,
      } as any);

      vi.mocked(prisma.tenantMembership.count).mockResolvedValue(8);
      vi.mocked(prisma.planEntitlement.findMany).mockResolvedValue([
        {
          id: "ent-1",
          planTier: PlanTier.PROFESSIONAL,
          featureKey: "pillar_ai",
          isEnabled: true,
          limitValue: 2000000,
          createdAt: now,
        },
        {
          id: "ent-2",
          planTier: PlanTier.PROFESSIONAL,
          featureKey: "erp_sync",
          isEnabled: true,
          limitValue: null,
          createdAt: now,
        },
      ]);

      const summary =
        await BillingService.getTenantSubscription("tenant-uuid-1");

      expect(summary.planTier).toBe(PlanTier.PROFESSIONAL);
      expect(summary.status).toBe(SubscriptionStatus.ACTIVE);
      expect(summary.seatLimit).toBe(15);
      expect(summary.activeSeats).toBe(8);
      expect(summary.remainingSeats).toBe(7);
      expect(summary.entitlements.pillar_ai?.isEnabled).toBe(true);
      expect(summary.entitlements.pillar_ai?.limitValue).toBe(2000000);
    });
  });

  describe("Billing Webhook Service: Event Lifecycle Transitions", () => {
    it("should reject webhook request if rawBody is missing", async () => {
      await expect(
        BillingWebhookService.processStripeWebhook({
          signature: "some-sig",
          rawBody: undefined,
          logger: mockLogger,
        }),
      ).rejects.toThrow("UNAUTHORIZED");
    });

    it("should reject webhook request if signature header is missing", async () => {
      await expect(
        BillingWebhookService.processStripeWebhook({
          signature: undefined,
          rawBody: JSON.stringify({ id: "evt_1" }),
          logger: mockLogger,
        }),
      ).rejects.toThrow("UNAUTHORIZED");
    });

    it("should reject webhook request if signature HMAC verification fails", async () => {
      const rawBody = JSON.stringify({ id: "evt_invalid_sig" });
      const badSig = generateValidStripeSignature(rawBody, "wrong_secret_key");
      await expect(
        BillingWebhookService.processStripeWebhook({
          signature: badSig,
          rawBody,
          logger: mockLogger,
        }),
      ).rejects.toThrow("UNAUTHORIZED");
    });

    it("should reject webhook request if timestamp is expired (replay attack)", async () => {
      const rawBody = JSON.stringify({ id: "evt_expired" });
      const expiredTimestamp = Math.floor(Date.now() / 1000) - 600;
      const expiredSig = generateValidStripeSignature(
        rawBody,
        testSecret,
        expiredTimestamp,
      );
      await expect(
        BillingWebhookService.processStripeWebhook({
          signature: expiredSig,
          rawBody,
          logger: mockLogger,
        }),
      ).rejects.toThrow("UNAUTHORIZED");
    });

    it("should handle duplicate webhook events idempotently via Redis", async () => {
      const rawBody = JSON.stringify({
        id: "evt_duplicate_test",
        type: "customer.subscription.updated",
        data: { object: {} },
      });
      const signature = generateValidStripeSignature(rawBody);

      // Simulate Redis NX returning null (key already exists)
      vi.mocked(redis.set).mockResolvedValueOnce(null as any);

      const result = await BillingWebhookService.processStripeWebhook({
        signature,
        rawBody,
        logger: mockLogger,
      });

      expect(result).toEqual({ received: true, duplicate: true });
      expect(prisma.subscription.update).not.toHaveBeenCalled();
    });

    it("should process checkout.session.completed: activate subscription and set Pro seatLimit to 15", async () => {
      const rawBody = JSON.stringify({
        id: "evt_checkout_success",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_12345",
            customer: "cus_stripe_123",
            subscription: "sub_stripe_abc",
            metadata: {
              tenantId: "tenant-uuid-1",
              targetTier: "PROFESSIONAL",
            },
          },
        },
      });
      const signature = generateValidStripeSignature(rawBody);
      vi.mocked(redis.set).mockResolvedValueOnce("OK");

      const result = await BillingWebhookService.processStripeWebhook({
        signature,
        rawBody,
        logger: mockLogger,
      });

      expect(result).toEqual({ received: true });
      expect(prisma.subscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId: "tenant-uuid-1" },
          update: expect.objectContaining({
            stripeSubscriptionId: "sub_stripe_abc",
            planTier: PlanTier.PROFESSIONAL,
            status: SubscriptionStatus.ACTIVE,
            seatLimit: 15,
          }),
        }),
      );
    });

    it("should process customer.subscription.updated: sync enterprise tier and cancellation schedules", async () => {
      const rawBody = JSON.stringify({
        id: "evt_sub_updated",
        type: "customer.subscription.updated",
        data: {
          object: {
            id: "sub_stripe_abc",
            customer: "cus_stripe_123",
            status: "active",
            cancel_at_period_end: true,
            current_period_start: 1710000000,
            current_period_end: 1712678400,
            metadata: {
              tenantId: "tenant-uuid-1",
              targetTier: "ENTERPRISE",
            },
          },
        },
      });
      const signature = generateValidStripeSignature(rawBody);
      vi.mocked(redis.set).mockResolvedValueOnce("OK");

      const result = await BillingWebhookService.processStripeWebhook({
        signature,
        rawBody,
        logger: mockLogger,
      });

      expect(result).toEqual({ received: true });
      expect(prisma.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId: "tenant-uuid-1" },
          data: expect.objectContaining({
            status: SubscriptionStatus.ACTIVE,
            planTier: PlanTier.ENTERPRISE,
            seatLimit: 9999,
            cancelAtPeriodEnd: true,
          }),
        }),
      );
    });

    it("should process customer.subscription.deleted: drop tenant back to STARTER with 3 seats", async () => {
      const rawBody = JSON.stringify({
        id: "evt_sub_deleted",
        type: "customer.subscription.deleted",
        data: {
          object: {
            id: "sub_stripe_abc",
            customer: "cus_stripe_123",
            metadata: {
              tenantId: "tenant-uuid-1",
            },
          },
        },
      });
      const signature = generateValidStripeSignature(rawBody);
      vi.mocked(redis.set).mockResolvedValueOnce("OK");

      const result = await BillingWebhookService.processStripeWebhook({
        signature,
        rawBody,
        logger: mockLogger,
      });

      expect(result).toEqual({ received: true });
      expect(prisma.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId: "tenant-uuid-1" },
          data: expect.objectContaining({
            planTier: PlanTier.STARTER,
            status: SubscriptionStatus.CANCELED,
            seatLimit: 3,
            stripeSubscriptionId: null,
            cancelAtPeriodEnd: false,
          }),
        }),
      );
    });

    it("should process invoice.payment_failed: mark status PAST_DUE and dispatch admin notifications", async () => {
      const rawBody = JSON.stringify({
        id: "evt_invoice_failed",
        type: "invoice.payment_failed",
        data: {
          object: {
            id: "in_12345",
            customer: "cus_stripe_123",
            subscription: "sub_stripe_abc",
          },
        },
      });
      const signature = generateValidStripeSignature(rawBody);
      vi.mocked(redis.set).mockResolvedValueOnce("OK");

      vi.mocked(prisma.subscription.findFirst).mockResolvedValue({
        id: "sub-1",
        tenantId: "tenant-uuid-1",
        stripeCustomerId: "cus_stripe_123",
      } as any);

      vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
        { userId: "user-admin-1", role: Role.Owner },
        { userId: "user-admin-2", role: Role.Admin },
      ] as any);

      const result = await BillingWebhookService.processStripeWebhook({
        signature,
        rawBody,
        logger: mockLogger,
      });

      expect(result).toEqual({ received: true });
      expect(prisma.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId: "tenant-uuid-1" },
          data: expect.objectContaining({
            status: SubscriptionStatus.PAST_DUE,
          }),
        }),
      );

      // Verify persistent in-app notifications created for tenant admins
      expect(prisma.notification.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            tenantId: "tenant-uuid-1",
            userId: "user-admin-1",
            type: "BILLING_PAYMENT_FAILED",
            priority: "urgent",
          }),
          expect.objectContaining({
            tenantId: "tenant-uuid-1",
            userId: "user-admin-2",
            type: "BILLING_PAYMENT_FAILED",
            priority: "urgent",
          }),
        ]),
      });

      // Verify notificationsQueue dispatched
      expect(notifyUsers).toHaveBeenCalledWith(
        prisma,
        expect.objectContaining({
          tenantId: "tenant-uuid-1",
          userIds: ["user-admin-1", "user-admin-2"],
          type: "BILLING_PAYMENT_FAILED",
          priority: "urgent",
        }),
      );
    });

    it("should handle unknown event types gracefully without error", async () => {
      const rawBody = JSON.stringify({
        id: "evt_unknown",
        type: "customer.created",
        data: { object: {} },
      });
      const signature = generateValidStripeSignature(rawBody);
      vi.mocked(redis.set).mockResolvedValueOnce("OK");

      const result = await BillingWebhookService.processStripeWebhook({
        signature,
        rawBody,
        logger: mockLogger,
      });

      expect(result).toEqual({ received: true, unhandled: true });
    });
  });
});
