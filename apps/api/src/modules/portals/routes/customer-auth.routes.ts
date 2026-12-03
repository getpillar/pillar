import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { prisma, tenantContext } from "@pillar/database";
import * as CustomerService from "@/modules/portals/services/customer.service.js";
import { CustomerLoginSchema, CustomerRegisterSchema } from "@pillar/shared";
import { requireCustomer } from "@/common/middleware/customer-auth.guard.js";
import {
  customerLoginRouteSchema,
  customerRegisterRouteSchema,
  customerMeRouteSchema,
} from "@/modules/portals/schemas/customer-auth.schema.js";
import {
  sendSuccess,
  sendBadRequest,
  sendUnauthorized,
  sendNotFound,
  sendForbidden,
  sendConflict,
} from "@/common/utils/response.util.js";
import {
  RateLimiter,
  enforceRateLimit,
  AccountLockoutTracker,
  buildAccountLockoutKey,
  enforceAccountLockout,
  recordAccountLockoutFailure,
} from "@/common/utils/rate-limiter.util.js";

const loginBruteForceLimiter = new RateLimiter(
  5,
  5 * 60 * 1000,
  "rl:customer:login:",
  { failClosed: true },
); // 5 attempts per 5 minutes per IP (fails closed with 503 if Redis unavailable)
export const customerAccountLockout = new AccountLockoutTracker(
  "rl:customer:acct-lock:",
  { failClosed: true },
); // Tenant-scoped per-account exponential lockout
const registerBruteForceLimiter = new RateLimiter(
  5,
  5 * 60 * 1000,
  "rl:customer:register:",
  { failClosed: true },
); // 5 attempts per 5 minutes per IP (fails closed with 503 if Redis unavailable)

/**
 * Resolves and validates a tenant by UUID or slug from the request headers.
 */
async function resolveAndValidateTenant(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<{
  id: string;
  slug: string;
  settings: Record<string, unknown>;
} | null> {
  const rawHeader = request.headers["x-tenant-id"];
  if (!rawHeader || typeof rawHeader !== "string") {
    sendBadRequest(reply, "MISSING_TENANT", "Tenant ID required");
    return null;
  }

  const identifier = rawHeader.trim();
  if (!identifier) {
    sendBadRequest(reply, "MISSING_TENANT", "Tenant ID required");
    return null;
  }

  const isUuid = z.string().uuid().safeParse(identifier).success;
  const isSlug = /^[a-z0-9-]+$/i.test(identifier) && identifier.length <= 100;

  if (!isUuid && !isSlug) {
    sendBadRequest(
      reply,
      "INVALID_TENANT",
      "Invalid X-Tenant-ID format (must be a valid UUID or tenant slug)",
    );
    return null;
  }

  const tenant = isUuid
    ? await prisma.tenant.findUnique({
        where: { id: identifier },
        select: { id: true, slug: true, settings: true },
      })
    : await prisma.tenant.findUnique({
        where: { slug: identifier.toLowerCase() },
        select: { id: true, slug: true, settings: true },
      });

  if (!tenant) {
    sendNotFound(reply, "Tenant");
    return null;
  }

  const settings =
    typeof tenant.settings === "object" && tenant.settings !== null
      ? (tenant.settings as Record<string, unknown>)
      : {};

  return {
    id: tenant.id,
    slug: tenant.slug,
    settings,
  };
}

// Public auth endpoints for customers
export const customerAuthRoutes: FastifyPluginAsync = async (fastify) => {
  const loginHandler = async (request: FastifyRequest, reply: FastifyReply) => {
    if (
      !(await enforceRateLimit(
        loginBruteForceLimiter,
        request.ip,
        reply,
        "RATE_LIMITED",
        "Too many login attempts... please try again later",
      ))
    ) {
      return;
    }

    const tenant = await resolveAndValidateTenant(request, reply);
    if (!tenant) {
      return;
    }

    const store = tenantContext.getStore();
    if (store) {
      store.tenantId = tenant.id;
    }

    if (tenant.settings.disableCustomerPortal === true) {
      return sendForbidden(
        reply,
        "FORBIDDEN",
        "Customer portal access is disabled for this tenant",
      );
    }

    const body = CustomerLoginSchema.parse(request.body);
    const accountKey = buildAccountLockoutKey(body.email, tenant.id);

    if (
      !(await enforceAccountLockout(
        customerAccountLockout,
        accountKey,
        reply,
        "RATE_LIMITED",
      ))
    ) {
      return;
    }

    const result = await CustomerService.login(
      tenant.id,
      body,
      fastify.jwt.sign.bind(fastify.jwt),
    );

    if (result.error === "UNAUTHORIZED") {
      if (
        !(await recordAccountLockoutFailure(
          customerAccountLockout,
          accountKey,
          reply,
        ))
      ) {
        return;
      }
      return sendUnauthorized(reply, "UNAUTHORIZED", result.message);
    }

    const { customer, token } = result.data!;

    await Promise.all([
      loginBruteForceLimiter.reset(request.ip),
      customerAccountLockout.reset(accountKey),
    ]);

    return sendSuccess(reply, {
      token,
      customer: {
        id: customer.id,
        email: customer.email,
        firstName: customer.firstName,
        lastName: customer.lastName,
      },
    });
  };

  const registerHandler = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => {
    if (
      !(await enforceRateLimit(
        registerBruteForceLimiter,
        request.ip,
        reply,
        "RATE_LIMITED",
        "Too many registration attempts... please try again later",
      ))
    ) {
      return;
    }

    const tenant = await resolveAndValidateTenant(request, reply);
    if (!tenant) {
      return;
    }

    const store = tenantContext.getStore();
    if (store) {
      store.tenantId = tenant.id;
    }

    if (tenant.settings.allowCustomerRegistration === false) {
      return sendForbidden(
        reply,
        "FORBIDDEN",
        "Customer registration is disabled for this tenant",
      );
    }

    const body = CustomerRegisterSchema.parse(request.body);
    const result = await CustomerService.register(tenant.id, body);

    if (result.error === "CONFLICT") {
      return sendConflict(reply, "CONFLICT", result.message);
    }

    return sendSuccess(reply, {
      id: result.data!.id,
      email: result.data!.email,
    });
  };

  const meHandler = async (request: FastifyRequest, reply: FastifyReply) => {
    const customerId = request.customerId;
    const tenantId = request.tenantId;

    if (!customerId || !tenantId) {
      return sendUnauthorized(
        reply,
        "UNAUTHORIZED",
        "Customer authentication required",
      );
    }

    const result = await CustomerService.getCurrentCustomer(
      tenantId,
      customerId,
    );

    if (result.error === "NOT_FOUND") {
      return sendNotFound(reply, "Customer");
    }

    return sendSuccess(reply, result.data);
  };

  const loginOpts = {
    schema: customerLoginRouteSchema,
    config: {
      rateLimit: {
        max: 5,
        timeWindow: "1 minute",
      },
    },
  };

  const registerOpts = {
    schema: customerRegisterRouteSchema,
    config: {
      rateLimit: {
        max: 10,
        timeWindow: "1 minute",
      },
    },
  };

  const meOpts = {
    preHandler: [requireCustomer],
    schema: customerMeRouteSchema,
  };

  // Support both /login and /auth/login under prefix /customer/auth
  fastify.post("/login", loginOpts, loginHandler);
  fastify.post("/auth/login", loginOpts, loginHandler);

  // Support both /register and /auth/register under prefix /customer/auth
  fastify.post("/register", registerOpts, registerHandler);
  fastify.post("/auth/register", registerOpts, registerHandler);

  // Support both /me and /auth/me under prefix /customer/auth
  fastify.get("/me", meOpts, meHandler);
  fastify.get("/auth/me", meOpts, meHandler);
};
