/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from "node:crypto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PlanTier, SubscriptionStatus, Role } from "@pillar/shared";
import { prisma } from "@pillar/database";
import { redis } from "@/common/redis.js";
import { notifyUsers } from "@/common/integrations/notifications.js";
import {
  isAllowedRedirectUrl,
  createCheckoutSessionSchema,
} from "@/modules/billing/schemas/billing.schemas.js";
import * as BillingService from "@/modules/billing/services/billing.service.js";
import * as BillingWebhookService from "@/modules/billing/services/billing-webhook.service.js";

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
      secretKey: "sk_test_mock_secret_key",
      webhookSecret: "whsec_valid_cryptographic_test_key_1234567890",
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
    del: vi.fn().mockResolvedValue(1),
  },
}));

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue({ queued: true }),
}));

describe("Points 4, 5, 6: Enterprise Billing & Stripe Hardening", () => {
  const testSecret = "whsec_valid_cryptographic_test_key_1234567890";
  const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  } as any;

  function generateValidStripeSignature(rawBody: string): string {
    const timestamp = Math.floor(Date.now() / 1000);
    const payload = `${timestamp}.${rawBody}`;
    const hash = crypto
      .createHmac("sha256", testSecret)
      .update(payload, "utf8")
      .digest("hex");
    return `t=${timestamp},v1=${hash}`;
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Point 4: Billing Security & Open Redirect Protection", () => {
    it("should allow relative redirect paths", () => {
      expect(isAllowedRedirectUrl("/settings/billing")).toBe(true);
      expect(isAllowedRedirectUrl("/dashboard?checkout=success")).toBe(true);
    });

    it("should reject malicious protocol-relative and external domains", () => {
      expect(isAllowedRedirectUrl("//evil.com")).toBe(false);
      expect(isAllowedRedirectUrl("https://evil.com/phishing")).toBe(false);
      expect(isAllowedRedirectUrl("javascript:alert(1)")).toBe(false);
    });

    it("should allow trusted application origin", () => {
      expect(
        isAllowedRedirectUrl("http://localhost:3000/settings/billing"),
      ).toBe(true);
    });

    it("should validate Zod createCheckoutSessionSchema with open redirect check", () => {
      const valid = createCheckoutSessionSchema.safeParse({
        targetTier: "PROFESSIONAL",
        successUrl: "/settings/billing?checkout=success",
        cancelUrl: "http://localhost:3000/settings/billing?checkout=cancel",
      });
      expect(valid.success).toBe(true);

      const invalid = createCheckoutSessionSchema.safeParse({
        targetTier: "PROFESSIONAL",
        successUrl: "https://attacker.site/steal",
      });
      expect(invalid.success).toBe(false);
    });

    it("should prevent duplicate active subscriptions with ACTIVE_SUBSCRIPTION_EXISTS (409)", async () => {
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
        id: "sub-1",
        tenantId: "tenant-1",
        stripeSubscriptionId: "sub_stripe_active_123",
        status: SubscriptionStatus.ACTIVE,
        planTier: PlanTier.PROFESSIONAL,
      } as any);

      await expect(
        BillingService.createCheckoutSession({
          tenantId: "tenant-1",
          userId: "user-1",
          input: {
            targetTier: "ENTERPRISE",
          },
        }),
      ).rejects.toMatchObject({
        code: "ACTIVE_SUBSCRIPTION_EXISTS",
        statusCode: 409,
      });
    });
  });

  describe("Point 5: Stripe Webhook Reliability & Lifecycle Expansion", () => {
    it("should release Redis idempotency key on handler failure so Stripe can retry", async () => {
      const rawBody = JSON.stringify({
        id: "evt_fail_test",
        type: "customer.subscription.updated",
        data: {
          object: {
            id: "sub_1",
            metadata: { tenantId: "tenant-fail" },
          },
        },
      });
      const signature = generateValidStripeSignature(rawBody);

      vi.mocked(redis.set).mockResolvedValueOnce("OK");
      // Simulate database crash during handler
      vi.mocked(prisma.subscription.update).mockRejectedValueOnce(
        new Error("Database connection failure"),
      );

      await expect(
        BillingWebhookService.processStripeWebhook({
          signature,
          rawBody,
          logger: mockLogger,
        }),
      ).rejects.toThrow("Database connection failure");

      // Verify Redis idempotency key was deleted
      expect(redis.del).toHaveBeenCalledWith("stripe:event:evt_fail_test");
    });

    it("should handle invoice.payment_succeeded and restore PAST_DUE subscription to ACTIVE", async () => {
      const rawBody = JSON.stringify({
        id: "evt_inv_paid",
        type: "invoice.payment_succeeded",
        data: {
          object: {
            id: "in_1",
            customer: "cus_1",
            subscription: "sub_1",
          },
        },
      });
      const signature = generateValidStripeSignature(rawBody);
      vi.mocked(redis.set).mockResolvedValueOnce("OK");
      vi.mocked(prisma.subscription.findFirst).mockResolvedValueOnce({
        id: "sub-row-1",
        tenantId: "tenant-past-due",
        stripeCustomerId: "cus_1",
        status: SubscriptionStatus.PAST_DUE,
      } as any);

      const result = await BillingWebhookService.processStripeWebhook({
        signature,
        rawBody,
        logger: mockLogger,
      });

      expect(result).toEqual({ received: true });
      expect(prisma.subscription.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId: "tenant-past-due" },
          data: { status: SubscriptionStatus.ACTIVE },
        }),
      );
    });

    it("should handle customer.subscription.created for direct enterprise Stripe agreements", async () => {
      const rawBody = JSON.stringify({
        id: "evt_sub_created",
        type: "customer.subscription.created",
        data: {
          object: {
            id: "sub_direct_1",
            customer: "cus_direct_1",
            status: "active",
            metadata: {
              tenantId: "tenant-enterprise-direct",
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
      expect(prisma.subscription.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId: "tenant-enterprise-direct" },
          create: expect.objectContaining({
            planTier: PlanTier.ENTERPRISE,
            status: SubscriptionStatus.ACTIVE,
            seatLimit: 9999,
          }),
        }),
      );
    });

    it("should handle customer.subscription.trial_will_end and notify tenant admins", async () => {
      const rawBody = JSON.stringify({
        id: "evt_trial_end",
        type: "customer.subscription.trial_will_end",
        data: {
          object: {
            id: "sub_trial",
            customer: "cus_trial",
            metadata: {
              tenantId: "tenant-trial",
            },
          },
        },
      });
      const signature = generateValidStripeSignature(rawBody);
      vi.mocked(redis.set).mockResolvedValueOnce("OK");
      vi.mocked(prisma.tenantMembership.findMany).mockResolvedValueOnce([
        { userId: "owner-1", role: Role.Owner },
      ] as any);

      const result = await BillingWebhookService.processStripeWebhook({
        signature,
        rawBody,
        logger: mockLogger,
      });

      expect(result).toEqual({ received: true });
      expect(prisma.notification.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            tenantId: "tenant-trial",
            userId: "owner-1",
            type: "BILLING_TRIAL_WILL_END",
          }),
        ]),
      });
      expect(notifyUsers).toHaveBeenCalled();
    });
  });

  describe("Point 6: Billing Enterprise Endpoints & Seat Accuracy", () => {
    it("should filter out deactivated users when counting active seats", async () => {
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
        id: "sub-1",
        tenantId: "tenant-1",
        planTier: PlanTier.PROFESSIONAL,
        status: SubscriptionStatus.ACTIVE,
        seatLimit: 15,
        cancelAtPeriodEnd: false,
        currentPeriodEnd: new Date(),
        stripeCustomerId: "cus_1",
      } as any);

      vi.mocked(prisma.planEntitlement.findMany).mockResolvedValue([]);
      vi.mocked(prisma.tenantMembership.count).mockResolvedValue(5);

      const summary = await BillingService.getTenantSubscription("tenant-1");

      expect(prisma.tenantMembership.count).toHaveBeenCalledWith({
        where: {
          tenantId: "tenant-1",
          user: { isActive: true },
        },
      });
      expect(summary.activeSeats).toBe(5);
      expect(summary.remainingSeats).toBe(10);
    });

    it("should return the public/authenticated plans catalog", async () => {
      vi.mocked(prisma.planEntitlement.findMany).mockResolvedValue([
        {
          id: "ent-1",
          planTier: PlanTier.STARTER,
          featureKey: "pillar_ai",
          isEnabled: false,
          limitValue: 0,
          createdAt: new Date(),
        },
        {
          id: "ent-2",
          planTier: PlanTier.PROFESSIONAL,
          featureKey: "pillar_ai",
          isEnabled: true,
          limitValue: 2000000,
          createdAt: new Date(),
        },
      ] as any);

      const plans = await BillingService.getAvailablePlans();

      expect(plans).toHaveLength(3);
      expect(plans.map((p) => p.tier)).toEqual([
        PlanTier.STARTER,
        PlanTier.PROFESSIONAL,
        PlanTier.ENTERPRISE,
      ]);
      expect(plans[1]?.features.pillar_ai?.isEnabled).toBe(true);
      expect(plans[1]?.seatLimit).toBe(15);
    });

    it("should cancel subscription at period end", async () => {
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
        id: "sub-1",
        tenantId: "tenant-1",
        planTier: PlanTier.PROFESSIONAL,
        stripeSubscriptionId: "sub_stripe_123",
        status: SubscriptionStatus.ACTIVE,
      } as any);

      const periodEnd = new Date(Date.now() + 86400000 * 15);
      vi.mocked(prisma.subscription.update).mockResolvedValue({
        cancelAtPeriodEnd: true,
        currentPeriodEnd: periodEnd,
        status: SubscriptionStatus.ACTIVE,
      } as any);

      const result =
        await BillingService.cancelSubscriptionAtPeriodEnd("tenant-1");

      expect(result.cancelAtPeriodEnd).toBe(true);
      expect(prisma.subscription.update).toHaveBeenCalledWith({
        where: { tenantId: "tenant-1" },
        data: { cancelAtPeriodEnd: true },
      });
    });

    it("should resume subscription scheduled for cancellation", async () => {
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
        id: "sub-1",
        tenantId: "tenant-1",
        planTier: PlanTier.PROFESSIONAL,
        stripeSubscriptionId: "sub_stripe_123",
        status: SubscriptionStatus.ACTIVE,
      } as any);

      const periodEnd = new Date(Date.now() + 86400000 * 15);
      vi.mocked(prisma.subscription.update).mockResolvedValue({
        cancelAtPeriodEnd: false,
        currentPeriodEnd: periodEnd,
        status: SubscriptionStatus.ACTIVE,
      } as any);

      const result = await BillingService.resumeSubscription("tenant-1");

      expect(result.cancelAtPeriodEnd).toBe(false);
      expect(prisma.subscription.update).toHaveBeenCalledWith({
        where: { tenantId: "tenant-1" },
        data: { cancelAtPeriodEnd: false },
      });
    });

    it("should return invoice payment history", async () => {
      const now = new Date();
      vi.mocked(prisma.subscription.findUnique).mockResolvedValue({
        id: "sub-1",
        tenantId: "tenant-1",
        stripeCustomerId: "cus_123",
        planTier: PlanTier.PROFESSIONAL,
        currentPeriodStart: now,
        currentPeriodEnd: now,
      } as any);

      const invoices = await BillingService.getTenantInvoices("tenant-1");

      expect(invoices.length).toBeGreaterThanOrEqual(1);
      expect(invoices[0]).toHaveProperty("id");
      expect(invoices[0]).toHaveProperty("amountPaid");
      expect(invoices[0]).toHaveProperty("status");
    });
  });
});
