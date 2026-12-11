import { prisma } from "@pillar/database";
import { stripeConfig, serverConfig } from "@pillar/config";
import type {
  TenantBillingSummary,
  CreateCheckoutSessionRequest,
  CreateCheckoutSessionResponse,
  CreatePortalSessionResponse,
  PlanCatalogItem,
  BillingInvoiceDTO,
  CancelSubscriptionResponse,
} from "@pillar/shared";
import { PlanTier, SubscriptionStatus } from "@pillar/shared";
import { invalidateTenantEntitlementsCache } from "@/plugins/entitlement.plugin.js";

const STRIPE_API_BASE = "https://api.stripe.com/v1";

function isLiveStripeConfigured(): boolean {
  return Boolean(
    !serverConfig.isTest &&
    stripeConfig.secretKey &&
    !stripeConfig.secretKey.includes("placeholder") &&
    !stripeConfig.secretKey.includes("mock") &&
    stripeConfig.secretKey.startsWith("sk_"),
  );
}

/**
 * Fails closed in production and staging if live Stripe billing keys are not configured.
 * Mock Stripe customers, checkout sessions, portal links, and invoices are only permitted
 * in development and test environments.
 */
function assertStripeConfiguredOrFailClosed(): void {
  if (
    !isLiveStripeConfigured() &&
    (serverConfig.isProd || serverConfig.isStaging)
  ) {
    const error = new Error(
      "Billing provider is not configured for this environment. Configure live Stripe credentials before invoking billing operations.",
    );
    (error as unknown as { code: string; statusCode: number }).code =
      "BILLING_NOT_CONFIGURED";
    (error as unknown as { code: string; statusCode: number }).statusCode = 503;
    throw error;
  }
}

/**
 * Resolves a redirect URL to an absolute URL ensuring Stripe receives a valid full URI.
 * Relative URLs are prepended with the trusted frontend base URL.
 */
export function resolveAbsoluteRedirectUrl(
  url?: string,
  defaultPath = "/settings/billing",
): string {
  if (!url) {
    return `${serverConfig.frontendUrl}${defaultPath}`;
  }
  if (url.startsWith("/")) {
    return `${serverConfig.frontendUrl}${url}`;
  }
  return url;
}

/**
 * Executes an authenticated request to the Stripe REST API supporting GET and POST.
 */
async function callStripeApi<T>(
  endpoint: string,
  params: Record<string, string | number | boolean | undefined> = {},
  method: "GET" | "POST" = "POST",
): Promise<T> {
  let url = `${STRIPE_API_BASE}${endpoint}`;
  let options: RequestInit;

  if (method === "GET") {
    const searchParams = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) {
        searchParams.append(key, String(value));
      }
    }
    const qs = searchParams.toString();
    if (qs) {
      url += (url.includes("?") ? "&" : "?") + qs;
    }
    options = {
      method: "GET",
      headers: {
        Authorization: `Bearer ${stripeConfig.secretKey}`,
      },
    };
  } else {
    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) {
        body.append(key, String(value));
      }
    }
    options = {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeConfig.secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    };
  }

  const response = await fetch(url, options);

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
    assertStripeConfiguredOrFailClosed();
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
 * Defends against concurrent duplicate subscriptions.
 */
export async function createCheckoutSession(params: {
  tenantId: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  input: CreateCheckoutSessionRequest;
}): Promise<CreateCheckoutSessionResponse> {
  const { tenantId, userEmail, userName, input } = params;

  // Existing subscription guard: prevent parallel concurrent subscriptions in Stripe
  const existingSub = await prisma.subscription.findUnique({
    where: { tenantId },
  });

  if (
    existingSub?.status === SubscriptionStatus.ACTIVE &&
    existingSub?.stripeSubscriptionId
  ) {
    const error = new Error(
      `Tenant already has an active ${existingSub.planTier} subscription. Please use the customer portal to update your tier or manage payment methods.`,
    );
    (error as unknown as { code: string; statusCode: number }).code =
      "ACTIVE_SUBSCRIPTION_EXISTS";
    (error as unknown as { code: string; statusCode: number }).statusCode = 409;
    throw error;
  }

  const customerId = await getOrCreateStripeCustomer(
    tenantId,
    userEmail,
    userName,
  );

  const priceId =
    input.targetTier === PlanTier.ENTERPRISE
      ? stripeConfig.enterprisePriceId
      : stripeConfig.proPriceId;

  const successUrl = resolveAbsoluteRedirectUrl(
    input.successUrl,
    "/settings/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}",
  );
  const cancelUrl = resolveAbsoluteRedirectUrl(
    input.cancelUrl,
    "/settings/billing?checkout=cancelled",
  );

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

  assertStripeConfiguredOrFailClosed();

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
  const portalReturnUrl = resolveAbsoluteRedirectUrl(
    returnUrl,
    "/settings/billing",
  );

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

  assertStripeConfiguredOrFailClosed();

  return {
    portalUrl: `${serverConfig.frontendUrl}/settings/billing?portal=mock`,
  };
}

/**
 * Retrieves the comprehensive subscription, accurate active seat count, and entitlement summary for a tenant.
 * Deactivated users (user.isActive === false) are excluded from active seat consumption.
 */
export async function getTenantSubscription(
  tenantId: string,
): Promise<TenantBillingSummary> {
  let subscription = await prisma.subscription.findUnique({
    where: { tenantId },
  });

  if (!subscription) {
    assertStripeConfiguredOrFailClosed();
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
      where: {
        tenantId,
        user: { isActive: true },
      },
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

/**
 * Returns the public or authenticated plan catalog with seat limits, pricing tiers, and entitlement details.
 */
export async function getAvailablePlans(): Promise<PlanCatalogItem[]> {
  const allEntitlements = await prisma.planEntitlement.findMany();

  const planDefs = [
    {
      tier: PlanTier.STARTER,
      name: "Starter",
      description:
        "Core project management essentials for small trade contractors and boutique builders.",
      seatLimit: 3,
      priceId: undefined,
      isCustomPricing: false,
    },
    {
      tier: PlanTier.PROFESSIONAL,
      name: "Professional",
      description:
        "Full project management, ERP synchronization, and AI standard project analytics.",
      seatLimit: 15,
      priceId: stripeConfig.proPriceId,
      isCustomPricing: false,
    },
    {
      tier: PlanTier.ENTERPRISE,
      name: "Enterprise",
      description:
        "Unlimited scale, custom AI limits, dedicated database, and enterprise SSO for general contractors.",
      seatLimit: 9999,
      priceId: stripeConfig.enterprisePriceId,
      isCustomPricing: true,
    },
  ];

  return planDefs.map((def) => {
    const tierEnts = allEntitlements.filter((e) => e.planTier === def.tier);
    const features: Record<
      string,
      { isEnabled: boolean; limitValue?: number | null }
    > = {};
    for (const ent of tierEnts) {
      features[ent.featureKey] = {
        isEnabled: ent.isEnabled,
        limitValue: ent.limitValue,
      };
    }
    return {
      ...def,
      features,
    };
  });
}

/**
 * Schedules cancellation of an active paid subscription at the end of the current billing period.
 */
export async function cancelSubscriptionAtPeriodEnd(
  tenantId: string,
): Promise<CancelSubscriptionResponse> {
  const subscription = await prisma.subscription.findUnique({
    where: { tenantId },
  });

  if (!subscription) {
    const error = new Error("Subscription not found");
    (error as unknown as { code: string; statusCode: number }).code =
      "NOT_FOUND";
    (error as unknown as { code: string; statusCode: number }).statusCode = 404;
    throw error;
  }

  if (
    subscription.planTier === PlanTier.STARTER ||
    !subscription.stripeSubscriptionId
  ) {
    const error = new Error(
      "Cannot cancel a Starter plan or a subscription without an active Stripe subscription",
    );
    (error as unknown as { code: string; statusCode: number }).code =
      "INVALID_SUBSCRIPTION_STATE";
    (error as unknown as { code: string; statusCode: number }).statusCode = 400;
    throw error;
  }

  if (isLiveStripeConfigured()) {
    await callStripeApi(`/subscriptions/${subscription.stripeSubscriptionId}`, {
      cancel_at_period_end: true,
    });
  } else {
    assertStripeConfiguredOrFailClosed();
  }

  const updated = await prisma.subscription.update({
    where: { tenantId },
    data: { cancelAtPeriodEnd: true },
  });

  return {
    cancelAtPeriodEnd: updated.cancelAtPeriodEnd,
    currentPeriodEnd: updated.currentPeriodEnd,
    status: updated.status as SubscriptionStatus,
  };
}

/**
 * Resumes a scheduled cancellation, keeping the subscription active into the next billing period.
 */
export async function resumeSubscription(
  tenantId: string,
): Promise<CancelSubscriptionResponse> {
  const subscription = await prisma.subscription.findUnique({
    where: { tenantId },
  });

  if (!subscription) {
    const error = new Error("Subscription not found");
    (error as unknown as { code: string; statusCode: number }).code =
      "NOT_FOUND";
    (error as unknown as { code: string; statusCode: number }).statusCode = 404;
    throw error;
  }

  if (
    subscription.planTier === PlanTier.STARTER ||
    !subscription.stripeSubscriptionId
  ) {
    const error = new Error(
      "Cannot resume a Starter plan or a subscription without an active Stripe subscription",
    );
    (error as unknown as { code: string; statusCode: number }).code =
      "INVALID_SUBSCRIPTION_STATE";
    (error as unknown as { code: string; statusCode: number }).statusCode = 400;
    throw error;
  }

  if (isLiveStripeConfigured()) {
    await callStripeApi(`/subscriptions/${subscription.stripeSubscriptionId}`, {
      cancel_at_period_end: false,
    });
  } else {
    assertStripeConfiguredOrFailClosed();
  }

  const updated = await prisma.subscription.update({
    where: { tenantId },
    data: { cancelAtPeriodEnd: false },
  });

  return {
    cancelAtPeriodEnd: updated.cancelAtPeriodEnd,
    currentPeriodEnd: updated.currentPeriodEnd,
    status: updated.status as SubscriptionStatus,
  };
}

/**
 * Retrieves the billing invoice and payment history for a tenant.
 */
export async function getTenantInvoices(
  tenantId: string,
  limit = 24,
): Promise<BillingInvoiceDTO[]> {
  const subscription = await prisma.subscription.findUnique({
    where: { tenantId },
  });

  if (!subscription || !subscription.stripeCustomerId) {
    return [];
  }

  if (isLiveStripeConfigured()) {
    interface StripeInvoiceItem {
      id: string;
      number: string | null;
      amount_paid: number;
      amount_due: number;
      currency: string;
      status: string;
      invoice_pdf: string | null;
      hosted_invoice_url: string | null;
      created: number;
      period_start: number;
      period_end: number;
    }

    const result = await callStripeApi<{ data: StripeInvoiceItem[] }>(
      "/invoices",
      { customer: subscription.stripeCustomerId, limit },
      "GET",
    );

    return (result.data || []).map((inv) => ({
      id: inv.id,
      number: inv.number,
      amountPaid: inv.amount_paid,
      amountDue: inv.amount_due,
      currency: inv.currency,
      status: inv.status,
      invoicePdf: inv.invoice_pdf,
      hostedInvoiceUrl: inv.hosted_invoice_url,
      createdAt: new Date(inv.created * 1000).toISOString(),
      periodStart: new Date(inv.period_start * 1000).toISOString(),
      periodEnd: new Date(inv.period_end * 1000).toISOString(),
    }));
  }

  assertStripeConfiguredOrFailClosed();

  // Development/Test mock invoices
  return [
    {
      id: `in_mock_${tenantId.replace(/-/g, "").slice(0, 10)}_01`,
      number: `INV-${new Date().getFullYear()}-001`,
      amountPaid:
        subscription.planTier === PlanTier.ENTERPRISE
          ? 49900
          : subscription.planTier === PlanTier.PROFESSIONAL
            ? 14900
            : 0,
      amountDue: 0,
      currency: "usd",
      status: "paid",
      invoicePdf: null,
      hostedInvoiceUrl: null,
      createdAt: subscription.currentPeriodStart.toISOString(),
      periodStart: subscription.currentPeriodStart.toISOString(),
      periodEnd: subscription.currentPeriodEnd.toISOString(),
    },
  ];
}
