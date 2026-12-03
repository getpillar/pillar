import crypto from "node:crypto";
import { stripeConfig } from "@pillar/config";
import { prisma, tenantContext, withSystemRlsBypass } from "@pillar/database";
import { PlanTier, SubscriptionStatus, Role } from "@pillar/shared";
import type { FastifyBaseLogger } from "fastify";
import { redis } from "@/common/redis.js";
import { notifyUsers } from "@/common/integrations/notifications.js";
import { invalidateTenantEntitlementsCache } from "@/plugins/entitlement.plugin.js";

const MAX_TIMESTAMP_DRIFT_SEC = 300; // 5 minutes tolerance

export interface StripeEventPayload {
  id: string;
  type: string;
  data: {
    object: Record<string, unknown>;
  };
  [key: string]: unknown;
}

export interface ProcessStripeWebhookParams {
  signature?: string | string[];
  rawBody?: string | Buffer;
  logger: FastifyBaseLogger;
}

/**
 * Validates Stripe signature using constant-time HMAC-SHA256 comparison and replay drift protection.
 */
export function verifyStripeSignature(
  rawBody: string | Buffer,
  signatureHeader: string,
  webhookSecret: string,
  toleranceSec = MAX_TIMESTAMP_DRIFT_SEC,
): boolean {
  if (!signatureHeader || !webhookSecret) {
    return false;
  }

  const items = signatureHeader.split(",");
  let timestampStr: string | null = null;
  const signatures: string[] = [];

  for (const item of items) {
    const [key, value] = item.split("=");
    if (!key || !value) continue;
    if (key.trim() === "t") {
      timestampStr = value.trim();
    } else if (key.trim() === "v1") {
      signatures.push(value.trim());
    }
  }

  if (!timestampStr || signatures.length === 0) {
    return false;
  }

  const timestampNum = Number.parseInt(timestampStr, 10);
  if (Number.isNaN(timestampNum)) {
    return false;
  }

  const currentUnixSec = Math.floor(Date.now() / 1000);
  if (Math.abs(currentUnixSec - timestampNum) > toleranceSec) {
    return false; // Replay attack or excessive clock drift
  }

  const bodyString =
    typeof rawBody === "string" ? rawBody : rawBody.toString("utf8");
  const signedPayload = `${timestampStr}.${bodyString}`;

  const computedSig = crypto
    .createHmac("sha256", webhookSecret)
    .update(signedPayload, "utf8")
    .digest("hex");
  const computedBuffer = Buffer.from(computedSig, "hex");

  for (const sig of signatures) {
    try {
      const sigBuffer = Buffer.from(sig, "hex");
      if (
        sigBuffer.length === computedBuffer.length &&
        crypto.timingSafeEqual(sigBuffer, computedBuffer)
      ) {
        return true;
      }
    } catch {
      continue;
    }
  }

  return false;
}

function mapStripeStatusToSubscriptionStatus(
  stripeStatus: string,
): SubscriptionStatus {
  switch (stripeStatus) {
    case "active":
      return SubscriptionStatus.ACTIVE;
    case "trialing":
      return SubscriptionStatus.TRIALING;
    case "past_due":
      return SubscriptionStatus.PAST_DUE;
    case "canceled":
      return SubscriptionStatus.CANCELED;
    case "unpaid":
      return SubscriptionStatus.UNPAID;
    default:
      return SubscriptionStatus.ACTIVE;
  }
}

function resolveTierAndSeats(
  targetTier?: string,
  priceId?: string,
): { planTier: PlanTier; seatLimit: number } {
  if (
    targetTier === PlanTier.ENTERPRISE ||
    priceId === stripeConfig.enterprisePriceId
  ) {
    return { planTier: PlanTier.ENTERPRISE, seatLimit: 9999 };
  }
  if (
    targetTier === PlanTier.PROFESSIONAL ||
    priceId === stripeConfig.proPriceId
  ) {
    return { planTier: PlanTier.PROFESSIONAL, seatLimit: 15 };
  }
  return { planTier: PlanTier.STARTER, seatLimit: 3 };
}

/**
 * Core processor for incoming Stripe webhook events.
 * Implements Redis deduplication with rollback on handler failure to prevent dropping events.
 */
export async function processStripeWebhook(params: ProcessStripeWebhookParams) {
  const { signature, rawBody, logger } = params;

  if (!rawBody) {
    logger.error("Missing raw body on Stripe webhook request.");
    throw new Error("UNAUTHORIZED");
  }

  const rawSignature = Array.isArray(signature) ? signature[0] : signature;
  if (!rawSignature || typeof rawSignature !== "string") {
    logger.warn("Stripe webhook received without stripe-signature header.");
    throw new Error("UNAUTHORIZED");
  }

  const secret = stripeConfig.webhookSecret;
  if (!secret || secret.includes("placeholder")) {
    logger.error(
      "Stripe webhook received but webhook secret is unconfigured or placeholder. Failing closed.",
    );
    throw new Error("UNAUTHORIZED");
  }

  const isValid = verifyStripeSignature(rawBody, rawSignature, secret);
  if (!isValid) {
    logger.warn("Invalid Stripe signature or replay attack detected.");
    throw new Error("UNAUTHORIZED");
  }

  const bodyString =
    typeof rawBody === "string" ? rawBody : rawBody.toString("utf8");
  let event: StripeEventPayload;
  try {
    event = JSON.parse(bodyString) as StripeEventPayload;
  } catch (err) {
    logger.error({ err }, "Failed to parse Stripe webhook JSON payload.");
    throw new Error("BAD_REQUEST");
  }

  if (!event?.id || !event?.type) {
    throw new Error("BAD_REQUEST");
  }

  // Idempotency check via Redis (24-hour TTL)
  const dedupKey = `stripe:event:${event.id}`;
  let acquiredLock = false;
  try {
    const acquired = await redis.set(dedupKey, "1", "EX", 86400, "NX");
    if (acquired !== "OK") {
      logger.info(
        { eventId: event.id, eventType: event.type },
        "Duplicate Stripe event ignored.",
      );
      return { received: true, duplicate: true };
    }
    acquiredLock = true;
  } catch (redisErr) {
    logger.warn({ redisErr }, "Redis idempotency check failed; proceeding.");
  }

  logger.info(
    { eventId: event.id, eventType: event.type },
    "Processing Stripe webhook event.",
  );

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        await handleCheckoutSessionCompleted(event.data.object, logger);
        break;
      }
      case "customer.subscription.created": {
        await handleSubscriptionCreated(event.data.object, logger);
        break;
      }
      case "customer.subscription.updated": {
        await handleSubscriptionUpdated(event.data.object, logger);
        break;
      }
      case "customer.subscription.deleted": {
        await handleSubscriptionDeleted(event.data.object, logger);
        break;
      }
      case "customer.subscription.trial_will_end": {
        await handleSubscriptionTrialWillEnd(event.data.object, logger);
        break;
      }
      case "invoice.payment_succeeded": {
        await handleInvoicePaymentSucceeded(event.data.object, logger);
        break;
      }
      case "invoice.payment_failed": {
        await handleInvoicePaymentFailed(event.data.object, logger);
        break;
      }
      default: {
        logger.debug(
          { eventType: event.type },
          "Unhandled Stripe event type received.",
        );
        return { received: true, unhandled: true };
      }
    }
  } catch (handlerErr) {
    if (acquiredLock) {
      try {
        await redis.del(dedupKey);
        logger.warn(
          { eventId: event.id, err: handlerErr },
          "Released Redis webhook idempotency key following handler error to allow Stripe retry.",
        );
      } catch (delErr) {
        logger.error(
          { delErr },
          "Failed to delete Redis idempotency key on error.",
        );
      }
    }
    throw handlerErr;
  }

  return { received: true };
}

/**
 * 1. checkout.session.completed:
 * Provisions Subscription, sets status to ACTIVE, links stripeSubscriptionId, and updates seatLimit.
 */
async function handleCheckoutSessionCompleted(
  session: Record<string, unknown>,
  logger: FastifyBaseLogger,
) {
  const customerId = session.customer as string | undefined;
  const subscriptionId = session.subscription as string | undefined;
  const metadata = (session.metadata as Record<string, string>) || {};
  const clientReferenceId = session.client_reference_id as string | undefined;

  let tenantId = metadata.tenantId || clientReferenceId;

  if (!tenantId && customerId) {
    const existing = await withSystemRlsBypass(() =>
      prisma.subscription.findUnique({
        where: { stripeCustomerId: customerId },
      }),
    );
    if (existing) {
      tenantId = existing.tenantId;
    }
  }

  if (!tenantId) {
    logger.warn(
      { sessionCustomer: customerId, sessionId: session.id },
      "checkout.session.completed received without identifiable tenantId.",
    );
    return;
  }

  const items = session.line_items as
    | { data?: Array<{ price?: { id?: string } }> }
    | undefined;
  const priceId = items?.data?.[0]?.price?.id;

  const { planTier, seatLimit } = resolveTierAndSeats(
    metadata.targetTier,
    priceId,
  );

  await tenantContext.run({ tenantId }, async () => {
    const periodStart = new Date();
    const periodEnd = new Date(new Date().setMonth(periodStart.getMonth() + 1));

    await prisma.subscription.upsert({
      where: { tenantId },
      create: {
        tenantId,
        stripeCustomerId: customerId || `cus_${tenantId.slice(0, 8)}`,
        stripeSubscriptionId: subscriptionId,
        stripePriceId: priceId,
        planTier,
        status: SubscriptionStatus.ACTIVE,
        seatLimit,
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
      },
      update: {
        stripeSubscriptionId: subscriptionId,
        stripeCustomerId: customerId,
        stripePriceId: priceId,
        planTier,
        status: SubscriptionStatus.ACTIVE,
        seatLimit,
        cancelAtPeriodEnd: false,
      },
    });

    logger.info(
      { tenantId, planTier, seatLimit },
      "Provisioned active subscription from checkout session.",
    );

    await invalidateTenantEntitlementsCache(tenantId);
  });
}

/**
 * 2. customer.subscription.created:
 * Synchronizes direct Stripe subscriptions created via API or Dashboard.
 */
async function handleSubscriptionCreated(
  subObj: Record<string, unknown>,
  logger: FastifyBaseLogger,
) {
  const subscriptionId = subObj.id as string | undefined;
  const customerId = subObj.customer as string | undefined;
  const stripeStatus = subObj.status as string;
  const cancelAtPeriodEnd = Boolean(subObj.cancel_at_period_end);
  const metadata = (subObj.metadata as Record<string, string>) || {};

  let tenantId = metadata.tenantId;

  if (!tenantId && customerId) {
    const existing = await withSystemRlsBypass(() =>
      prisma.subscription.findUnique({
        where: { stripeCustomerId: customerId },
      }),
    );
    if (existing) {
      tenantId = existing.tenantId;
    }
  }

  if (!tenantId) {
    logger.warn(
      { subscriptionId, customerId },
      "customer.subscription.created received without identifiable tenantId.",
    );
    return;
  }

  const items = subObj.items as
    | { data?: Array<{ price?: { id?: string } }> }
    | undefined;
  const priceId = items?.data?.[0]?.price?.id;

  const status = mapStripeStatusToSubscriptionStatus(stripeStatus);
  const { planTier, seatLimit } = resolveTierAndSeats(
    metadata.targetTier,
    priceId,
  );

  const currentPeriodStart = subObj.current_period_start
    ? new Date(Number(subObj.current_period_start) * 1000)
    : new Date();
  const currentPeriodEnd = subObj.current_period_end
    ? new Date(Number(subObj.current_period_end) * 1000)
    : new Date(new Date().setMonth(currentPeriodStart.getMonth() + 1));

  await tenantContext.run({ tenantId }, async () => {
    await prisma.subscription.upsert({
      where: { tenantId },
      create: {
        tenantId,
        stripeCustomerId: customerId || `cus_${tenantId.slice(0, 8)}`,
        stripeSubscriptionId: subscriptionId,
        stripePriceId: priceId,
        planTier,
        status,
        seatLimit,
        currentPeriodStart,
        currentPeriodEnd,
        cancelAtPeriodEnd,
      },
      update: {
        stripeSubscriptionId: subscriptionId,
        stripePriceId: priceId,
        planTier,
        status,
        seatLimit,
        cancelAtPeriodEnd,
        currentPeriodStart,
        currentPeriodEnd,
      },
    });

    logger.info(
      { tenantId, planTier, status, subscriptionId },
      "Synchronized direct subscription creation from Stripe.",
    );

    await invalidateTenantEntitlementsCache(tenantId);
  });
}

/**
 * 3. customer.subscription.updated:
 * Syncs tier updates, downgrades, and cancellation schedules.
 */
async function handleSubscriptionUpdated(
  subObj: Record<string, unknown>,
  logger: FastifyBaseLogger,
) {
  const subscriptionId = subObj.id as string | undefined;
  const customerId = subObj.customer as string | undefined;
  const stripeStatus = subObj.status as string;
  const cancelAtPeriodEnd = Boolean(subObj.cancel_at_period_end);
  const metadata = (subObj.metadata as Record<string, string>) || {};

  let tenantId = metadata.tenantId;

  if (!tenantId && subscriptionId) {
    const existing = await withSystemRlsBypass(() =>
      prisma.subscription.findFirst({
        where: {
          OR: [
            { stripeSubscriptionId: subscriptionId },
            ...(customerId ? [{ stripeCustomerId: customerId }] : []),
          ],
        },
      }),
    );
    if (existing) {
      tenantId = existing.tenantId;
    }
  }

  if (!tenantId) {
    logger.warn(
      { subscriptionId, customerId },
      "customer.subscription.updated received without identifiable tenantId.",
    );
    return;
  }

  // Extract price id from items if available
  const items = subObj.items as
    | { data?: Array<{ price?: { id?: string } }> }
    | undefined;
  const priceId = items?.data?.[0]?.price?.id;

  const status = mapStripeStatusToSubscriptionStatus(stripeStatus);
  const { planTier, seatLimit } = resolveTierAndSeats(
    metadata.targetTier,
    priceId,
  );

  const currentPeriodStart = subObj.current_period_start
    ? new Date(Number(subObj.current_period_start) * 1000)
    : undefined;
  const currentPeriodEnd = subObj.current_period_end
    ? new Date(Number(subObj.current_period_end) * 1000)
    : undefined;

  await tenantContext.run({ tenantId }, async () => {
    await prisma.subscription.update({
      where: { tenantId },
      data: {
        status,
        planTier,
        seatLimit,
        cancelAtPeriodEnd,
        ...(stripeStatus === "canceled"
          ? { stripeSubscriptionId: null }
          : { stripeSubscriptionId: subscriptionId }),
        ...(currentPeriodStart ? { currentPeriodStart } : {}),
        ...(currentPeriodEnd ? { currentPeriodEnd } : {}),
        ...(priceId ? { stripePriceId: priceId } : {}),
      },
    });

    logger.info(
      { tenantId, status, planTier, cancelAtPeriodEnd },
      "Synchronized subscription update from Stripe.",
    );

    await invalidateTenantEntitlementsCache(tenantId);
  });
}

/**
 * 4. customer.subscription.deleted:
 * Drops tenant back to STARTER (seatLimit: 3, status: CANCELED).
 */
async function handleSubscriptionDeleted(
  subObj: Record<string, unknown>,
  logger: FastifyBaseLogger,
) {
  const subscriptionId = subObj.id as string | undefined;
  const customerId = subObj.customer as string | undefined;
  const metadata = (subObj.metadata as Record<string, string>) || {};

  let tenantId = metadata.tenantId;

  if (!tenantId && subscriptionId) {
    const existing = await withSystemRlsBypass(() =>
      prisma.subscription.findFirst({
        where: {
          OR: [
            { stripeSubscriptionId: subscriptionId },
            ...(customerId ? [{ stripeCustomerId: customerId }] : []),
          ],
        },
      }),
    );
    if (existing) {
      tenantId = existing.tenantId;
    }
  }

  if (!tenantId) {
    logger.warn(
      { subscriptionId, customerId },
      "customer.subscription.deleted received without identifiable tenantId.",
    );
    return;
  }

  await tenantContext.run({ tenantId }, async () => {
    await prisma.subscription.update({
      where: { tenantId },
      data: {
        planTier: PlanTier.STARTER,
        status: SubscriptionStatus.CANCELED,
        seatLimit: 3,
        stripeSubscriptionId: null,
        cancelAtPeriodEnd: false,
      },
    });

    logger.info(
      { tenantId },
      "Subscription deleted: tenant dropped back to STARTER tier.",
    );

    await invalidateTenantEntitlementsCache(tenantId);
  });
}

/**
 * 5. customer.subscription.trial_will_end:
 * Dispatches notification to tenant admins that trial period will end in 3 days.
 */
async function handleSubscriptionTrialWillEnd(
  subObj: Record<string, unknown>,
  logger: FastifyBaseLogger,
) {
  const customerId = subObj.customer as string | undefined;
  const subscriptionId = subObj.id as string | undefined;
  const metadata = (subObj.metadata as Record<string, string>) || {};

  let tenantId = metadata.tenantId;

  if (!tenantId && (customerId || subscriptionId)) {
    const existing = await withSystemRlsBypass(() =>
      prisma.subscription.findFirst({
        where: {
          OR: [
            ...(customerId ? [{ stripeCustomerId: customerId }] : []),
            ...(subscriptionId
              ? [{ stripeSubscriptionId: subscriptionId }]
              : []),
          ],
        },
      }),
    );
    if (existing) {
      tenantId = existing.tenantId;
    }
  }

  if (!tenantId) {
    logger.warn(
      { customerId, subscriptionId },
      "customer.subscription.trial_will_end received without identifiable tenantId.",
    );
    return;
  }

  await tenantContext.run({ tenantId }, async () => {
    const adminMembers = await prisma.tenantMembership.findMany({
      where: {
        tenantId,
        role: { in: [Role.Owner, Role.Admin] },
      },
      select: { userId: true },
    });

    const adminUserIds = adminMembers.map((m) => m.userId);

    if (adminUserIds.length > 0) {
      const notificationData = {
        tenantId,
        userIds: adminUserIds,
        type: "BILLING_TRIAL_WILL_END",
        title: "Subscription Trial Ending Soon",
        message:
          "Your platform trial is ending in 3 days. Please add payment details to continue uninterrupted service.",
        link: "/settings/billing",
        priority: "urgent" as const,
      };

      try {
        await prisma.notification.createMany({
          data: adminUserIds.map((userId) => ({
            tenantId,
            userId,
            type: notificationData.type,
            title: notificationData.title,
            message: notificationData.message,
            link: notificationData.link,
            priority: notificationData.priority,
          })),
        });
      } catch (dbErr) {
        logger.error(
          { dbErr },
          "Failed to create Notification records for trial end.",
        );
      }

      try {
        await notifyUsers(prisma, notificationData);
      } catch (queueErr) {
        logger.error(
          { queueErr },
          "Failed to dispatch notification for trial end.",
        );
      }
    }
  });
}

/**
 * 6. invoice.payment_succeeded:
 * Restores PAST_DUE or UNPAID subscriptions to ACTIVE standing.
 */
async function handleInvoicePaymentSucceeded(
  invoice: Record<string, unknown>,
  logger: FastifyBaseLogger,
) {
  const customerId = invoice.customer as string | undefined;
  const subscriptionId = invoice.subscription as string | undefined;

  let tenantId: string | undefined;

  if (customerId || subscriptionId) {
    const existing = await withSystemRlsBypass(() =>
      prisma.subscription.findFirst({
        where: {
          OR: [
            ...(customerId ? [{ stripeCustomerId: customerId }] : []),
            ...(subscriptionId
              ? [{ stripeSubscriptionId: subscriptionId }]
              : []),
          ],
        },
      }),
    );
    if (existing) {
      tenantId = existing.tenantId;
    }
  }

  if (!tenantId) {
    logger.warn(
      { invoiceCustomer: customerId, invoiceSubscription: subscriptionId },
      "invoice.payment_succeeded received without identifiable tenantId.",
    );
    return;
  }

  await tenantContext.run({ tenantId }, async () => {
    await prisma.subscription.update({
      where: { tenantId },
      data: {
        status: SubscriptionStatus.ACTIVE,
      },
    });

    logger.info(
      { tenantId },
      "Invoice payment succeeded: confirmed ACTIVE subscription standing.",
    );

    await invalidateTenantEntitlementsCache(tenantId);
  });
}

/**
 * 7. invoice.payment_failed:
 * Marks status as PAST_DUE and dispatches tenant admin notifications via queue and Notification table.
 */
async function handleInvoicePaymentFailed(
  invoice: Record<string, unknown>,
  logger: FastifyBaseLogger,
) {
  const customerId = invoice.customer as string | undefined;
  const subscriptionId = invoice.subscription as string | undefined;

  let tenantId: string | undefined;

  if (customerId || subscriptionId) {
    const existing = await withSystemRlsBypass(() =>
      prisma.subscription.findFirst({
        where: {
          OR: [
            ...(customerId ? [{ stripeCustomerId: customerId }] : []),
            ...(subscriptionId
              ? [{ stripeSubscriptionId: subscriptionId }]
              : []),
          ],
        },
      }),
    );
    if (existing) {
      tenantId = existing.tenantId;
    }
  }

  if (!tenantId) {
    logger.warn(
      { invoiceCustomer: customerId, invoiceSubscription: subscriptionId },
      "invoice.payment_failed received without identifiable tenantId.",
    );
    return;
  }

  await tenantContext.run({ tenantId }, async () => {
    // 1. Mark subscription status as PAST_DUE
    await prisma.subscription.update({
      where: { tenantId },
      data: {
        status: SubscriptionStatus.PAST_DUE,
      },
    });

    logger.warn(
      { tenantId },
      "Invoice payment failed: Subscription marked as PAST_DUE.",
    );

    // 2. Locate tenant Owners & Admins for notification dispatch
    const adminMembers = await prisma.tenantMembership.findMany({
      where: {
        tenantId,
        role: { in: [Role.Owner, Role.Admin] },
      },
      select: { userId: true },
    });

    const adminUserIds = adminMembers.map((m) => m.userId);

    if (adminUserIds.length > 0) {
      const notificationData = {
        tenantId,
        userIds: adminUserIds,
        type: "BILLING_PAYMENT_FAILED",
        title: "Subscription Payment Failed",
        message:
          "Your latest subscription payment failed. Please update your payment method to ensure uninterrupted platform access.",
        link: "/settings/billing",
        priority: "urgent" as const,
      };

      // Create persistent Notification records
      try {
        await prisma.notification.createMany({
          data: adminUserIds.map((userId) => ({
            tenantId,
            userId,
            type: notificationData.type,
            title: notificationData.title,
            message: notificationData.message,
            link: notificationData.link,
            priority: notificationData.priority,
          })),
        });
      } catch (dbErr) {
        logger.error({ dbErr }, "Failed to create Notification records.");
      }

      // Dispatch async notification delivery via BullMQ
      try {
        await notifyUsers(prisma, notificationData);
      } catch (queueErr) {
        logger.error(
          { queueErr },
          "Failed to dispatch notification to notificationsQueue.",
        );
      }
    }
  });
}
