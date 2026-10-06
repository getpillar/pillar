import { Role } from "@pillar/shared";
import type { FastifyPluginAsync } from "fastify";
import { prisma } from "@pillar/database";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import { sendSuccess } from "@/common/utils/response.util.js";
import {
  createCheckoutSessionSchema,
  createPortalSessionSchema,
} from "../schemas/billing.schemas.js";
import * as BillingService from "../services/billing.service.js";

export const billingRoutes: FastifyPluginAsync = async (fastify) => {
  /**
   * POST /create-checkout-session
   * Generates a Stripe Checkout URL for Starter -> Pro or Enterprise upgrades.
   * Restricted to Tenant Owners and Admins.
   */
  fastify.post(
    "/create-checkout-session",
    {
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);
      const input = createCheckoutSessionSchema.parse(request.body);

      // Fetch user profile info to prefill Stripe Customer data
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, name: true },
      });

      const session = await BillingService.createCheckoutSession({
        tenantId,
        userId,
        userEmail: user?.email,
        userName: user?.name,
        input,
      });

      return sendSuccess(reply, session);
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
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const input = createPortalSessionSchema.parse(request.body || {});

      const session = await BillingService.createPortalSession({
        tenantId,
        returnUrl: input.returnUrl,
      });

      return sendSuccess(reply, session);
    },
  );

  /**
   * GET /subscription
   * Returns current tenant subscription details, seat utilization, remaining seats, and active entitlements.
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
};
