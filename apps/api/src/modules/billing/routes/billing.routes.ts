import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { prisma } from "@pillar/database";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendConflict,
  sendBadRequest,
  sendNotFound,
} from "@/common/utils/response.util.js";
import {
  createCheckoutSessionSchema,
  createPortalSessionSchema,
  getInvoicesQuerySchema,
  type CreateCheckoutSessionInput,
  type CreatePortalSessionInput,
  type GetInvoicesQueryInput,
} from "../schemas/billing.schemas.js";
import * as BillingService from "../services/billing.service.js";

export const billingRoutes: FastifyPluginAsync = async (fastify) => {
  /**
   * GET /plans
   * Returns public or authenticated plan catalog with seat limits, pricing tiers, and entitlement details.
   */
  fastify.get("/plans", async (_request, reply) => {
    const plans = await BillingService.getAvailablePlans();
    return sendSuccess(reply, plans);
  });

  /**
   * POST /create-checkout-session
   * Generates a Stripe Checkout URL for Starter -> Pro or Enterprise upgrades.
   * Restricted to Tenant Owners and Admins.
   * Defends against duplicate active subscriptions.
   */
  fastify.post(
    "/create-checkout-session",
    {
      schema: {
        body: createCheckoutSessionSchema,
      },
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const input = request.body as CreateCheckoutSessionInput;

      // Fetch user profile info to prefill Stripe Customer data
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, name: true },
      });

      try {
        const session = await BillingService.createCheckoutSession({
          tenantId,
          userId,
          userEmail: user?.email,
          userName: user?.name,
          input,
        });

        return sendSuccess(reply, session);
      } catch (err: unknown) {
        const error = err as Error & { code?: string; statusCode?: number };
        if (
          error.code === "ACTIVE_SUBSCRIPTION_EXISTS" ||
          error.statusCode === 409
        ) {
          return sendConflict(
            reply,
            "ACTIVE_SUBSCRIPTION_EXISTS",
            error.message,
          );
        }
        throw err;
      }
    },
  );

  /**
   * POST /create-portal-session
   * Generates a Stripe Customer Portal session link for managing payment methods and invoices.
   * Restricted to Tenant Owners and Admins.
   */
  fastify.post(
    "/create-portal-session",
    {
      schema: {
        body: createPortalSessionSchema.nullable().optional(),
      },
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const input =
        (request.body as CreatePortalSessionInput | undefined | null) ?? {};

      const session = await BillingService.createPortalSession({
        tenantId,
        returnUrl: input?.returnUrl,
      });

      return sendSuccess(reply, session);
    },
  );

  /**
   * GET /subscription
   * Returns current tenant subscription details, accurate seat utilization, remaining seats, and active entitlements.
   * Accessible to any member of the tenant.
   */
  fastify.get(
    "/subscription",
    {
      preHandler: [
        requireTenant,
        requireRoles([
          Role.Owner,
          Role.Admin,
          Role.Manager,
          Role.Member,
          Role.Viewer,
        ]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const summary = await BillingService.getTenantSubscription(tenantId);
      return sendSuccess(reply, summary);
    },
  );

  /**
   * GET /invoices
   * Returns billing and invoice payment history for the tenant's Stripe customer.
   * Restricted to Tenant Owners and Admins.
   */
  fastify.get(
    "/invoices",
    {
      schema: {
        querystring: getInvoicesQuerySchema,
      },
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = (request.query as GetInvoicesQueryInput) || {};
      const invoices = await BillingService.getTenantInvoices(
        tenantId,
        query.limit,
      );
      return sendSuccess(reply, invoices);
    },
  );

  /**
   * POST /cancel-subscription
   * Schedules subscription cancellation at the end of the current billing period.
   * Restricted to Tenant Owners.
   */
  fastify.post(
    "/cancel-subscription",
    {
      preHandler: [requireTenant, requireRoles([Role.Owner])],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      try {
        const result =
          await BillingService.cancelSubscriptionAtPeriodEnd(tenantId);
        return sendSuccess(reply, result);
      } catch (err: unknown) {
        const error = err as Error & { code?: string; statusCode?: number };
        if (error.code === "NOT_FOUND" || error.statusCode === 404) {
          return sendNotFound(reply, "Subscription");
        }
        if (
          error.code === "INVALID_SUBSCRIPTION_STATE" ||
          error.statusCode === 400
        ) {
          return sendBadRequest(
            reply,
            "INVALID_SUBSCRIPTION_STATE",
            error.message,
          );
        }
        throw err;
      }
    },
  );

  /**
   * POST /resume-subscription
   * Resumes a subscription scheduled for cancellation, retaining active recurring status.
   * Restricted to Tenant Owners.
   */
  fastify.post(
    "/resume-subscription",
    {
      preHandler: [requireTenant, requireRoles([Role.Owner])],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      try {
        const result = await BillingService.resumeSubscription(tenantId);
        return sendSuccess(reply, result);
      } catch (err: unknown) {
        const error = err as Error & { code?: string; statusCode?: number };
        if (error.code === "NOT_FOUND" || error.statusCode === 404) {
          return sendNotFound(reply, "Subscription");
        }
        if (
          error.code === "INVALID_SUBSCRIPTION_STATE" ||
          error.statusCode === 400
        ) {
          return sendBadRequest(
            reply,
            "INVALID_SUBSCRIPTION_STATE",
            error.message,
          );
        }
        throw err;
      }
    },
  );
};
