import { prisma } from "@pillar/database";
import { stripeConfig, serverConfig } from "@pillar/config";
import type {
  TenantBillingSummary,
  CreateCheckoutSessionRequest,
  CreateCheckoutSessionResponse,
  CreatePortalSessionResponse,
} from "@pillar/shared";
import { PlanTier, SubscriptionStatus } from "@pillar/shared";
import { invalidateTenantEntitlementsCache } from "@/plugins/entitlement.plugin.js";

const STRIPE_API_BASE = "https://api.stripe.com/v1";

function isLiveStripeConfigured(): boolean {
  return Boolean(
    stripeConfig.secretKey &&
    !stripeConfig.secretKey.includes("placeholder") &&
    stripeConfig.secretKey.startsWith("sk_"),
  );
}

/**
 * Executes an authenticated request to the Stripe REST API.
 */
async function callStripeApi<T>(
  endpoint: string,
  params: Record<string, string | number | boolean | undefined>,
): Promise<T> {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      body.append(key, String(value));
    }
  }

  const response = await fetch(`${STRIPE_API_BASE}${endpoint}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stripeConfig.secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Stripe API error (${response.status}): ${errorText}`);
  }

  return (await response.json()) as T;
}

/**
 * Retrieves existing or provisions a new Stripe Customer ID for a tenant.
 */
export async function getOrCreateStripeCustomer(
  tenantId: string,
  userEmail?: string,
  userName?: string,
): Promise<string> {
  const existingSub = await prisma.subscription.findUnique({
    where: { tenantId },
  });

  if (existingSub?.stripeCustomerId) {
    return existingSub.stripeCustomerId;
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
  });

  let customerId: string;

  if (isLiveStripeConfigured()) {
    const stripeCustomer = await callStripeApi<{ id: string }>("/customers", {
      email: userEmail,
      name: tenant?.name || userName || "Pillar Customer",
      "metadata[tenantId]": tenantId,
    });
    customerId = stripeCustomer.id;
  } else {
    customerId = `cus_mock_${tenantId.replace(/-/g, "").slice(0, 14)}`;
  }

  // Provision or upsert initial starter subscription record with customer ID
  const periodStart = new Date();
  const periodEnd = new Date(new Date().setMonth(periodStart.getMonth() + 1));

  await prisma.subscription.upsert({
    where: { tenantId },
    create: {
      tenantId,
      stripeCustomerId: customerId,
      planTier: PlanTier.STARTER,
      status: SubscriptionStatus.TRIALING,
      seatLimit: 3,
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
    },
    update: {
      stripeCustomerId: customerId,
    },
  });

  await invalidateTenantEntitlementsCache(tenantId);

  return customerId;
}

/**
 * Creates a Stripe Checkout Session for upgrading from Starter -> Pro or Enterprise.
 */
export async function createCheckoutSession(params: {
  tenantId: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  input: CreateCheckoutSessionRequest;
}): Promise<CreateCheckoutSessionResponse> {
  const { tenantId, userEmail, userName, input } = params;
  const customerId = await getOrCreateStripeCustomer(
    tenantId,
    userEmail,
    userName,
  );

  const priceId =
    input.targetTier === PlanTier.ENTERPRISE
      ? stripeConfig.enterprisePriceId
      : stripeConfig.proPriceId;

  const successUrl =
    input.successUrl ||
    `${serverConfig.frontendUrl}/settings/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`;
  const cancelUrl =
    input.cancelUrl ||
    `${serverConfig.frontendUrl}/settings/billing?checkout=cancelled`;

  if (isLiveStripeConfigured()) {
    const session = await callStripeApi<{ id: string; url: string }>(
      "/checkout/sessions",
      {
        customer: customerId,
        mode: "subscription",
        "line_items[0][price]": priceId,
        "line_items[0][quantity]": 1,
        success_url: successUrl,
        cancel_url: cancelUrl,
        "metadata[tenantId]": tenantId,
        "metadata[targetTier]": input.targetTier,
      },
    );

    return {
      checkoutUrl: session.url,
      sessionId: session.id,
    };
  }

  // Safe development/test mock fallback
  const mockSessionId = `cs_mock_${Date.now()}`;
  const mockCheckoutUrl = `${serverConfig.frontendUrl}/settings/billing?mock_checkout=true&session_id=${mockSessionId}&tier=${input.targetTier}`;

  return {
    checkoutUrl: mockCheckoutUrl,
    sessionId: mockSessionId,
  };
}

/**
 * Generates a Stripe Customer Portal session link for self-serve payment and invoice management.
 */
export async function createPortalSession(params: {
  tenantId: string;
  returnUrl?: string;
}): Promise<CreatePortalSessionResponse> {
  const { tenantId, returnUrl } = params;
  const customerId = await getOrCreateStripeCustomer(tenantId);
  const portalReturnUrl =
    returnUrl || `${serverConfig.frontendUrl}/settings/billing`;

  if (isLiveStripeConfigured()) {
    const session = await callStripeApi<{ url: string }>(
      "/billing_portal/sessions",
      {
        customer: customerId,
        return_url: portalReturnUrl,
      },
    );

    return {
      portalUrl: session.url,
    };
  }

  return {
    portalUrl: `${serverConfig.frontendUrl}/settings/billing?portal=mock`,
  };
}

/**
 * Retrieves the comprehensive subscription, active seat count, and entitlement summary for a tenant.
 */
export async function getTenantSubscription(
  tenantId: string,
): Promise<TenantBillingSummary> {
  let subscription = await prisma.subscription.findUnique({
    where: { tenantId },
  });

  if (!subscription) {
    const customerId = `cus_mock_${tenantId.replace(/-/g, "").slice(0, 14)}`;
    const periodStart = new Date();
    const periodEnd = new Date(new Date().setMonth(periodStart.getMonth() + 1));

    subscription = await prisma.subscription.create({
      data: {
        tenantId,
        stripeCustomerId: customerId,
        planTier: PlanTier.STARTER,
        status: SubscriptionStatus.TRIALING,
        seatLimit: 3,
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
      },
    });
  }

  const [activeSeats, entitlements] = await Promise.all([
    prisma.tenantMembership.count({
      where: { tenantId },
    }),
    prisma.planEntitlement.findMany({
      where: { planTier: subscription.planTier },
    }),
  ]);

  const entitlementMap: Record<
    string,
    { isEnabled: boolean; limitValue?: number | null }
  > = {};
  for (const ent of entitlements) {
    entitlementMap[ent.featureKey] = {
      isEnabled: ent.isEnabled,
      limitValue: ent.limitValue,
    };
  }

  const seatLimit = subscription.seatLimit ?? 3;
  const remainingSeats = Math.max(0, seatLimit - activeSeats);

  return {
    tenantId,
    planTier: subscription.planTier as PlanTier,
    status: subscription.status as SubscriptionStatus,
    seatLimit,
    activeSeats,
    remainingSeats,
    cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
    currentPeriodEnd: subscription.currentPeriodEnd,
    stripeCustomerId: subscription.stripeCustomerId,
    entitlements: entitlementMap,
  };
}
