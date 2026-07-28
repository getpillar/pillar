import type { FastifyPluginAsync } from "fastify";
import * as CustomerService from "@/modules/portals/services/customer.service.js";
import { CustomerLoginSchema, CustomerRegisterSchema } from "@pillar/shared";
import {
  sendSuccess,
  sendBadRequest,
  sendUnauthorized,
  sendConflict,
  sendTooManyRequests,
} from "@/common/utils/response.util.js";
import { RateLimiter } from "@/common/utils/rate-limiter.util.js";

const loginBruteForceLimiter = new RateLimiter(5, 5 * 60 * 1000); // 5 attempts per 5 minutes per IP

// Public auth endpoints for customers
export const customerAuthRoutes: FastifyPluginAsync = async (fastify) => {
  // POST /api/v1/client/portal/auth/login
  // Using 'client/portal' in route prefix to bypass internal requireUser middleware
  fastify.post(
    "/auth/login",
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      if (!(await loginBruteForceLimiter.check(request.ip))) {
        return sendTooManyRequests(
          reply,
          "RATE_LIMITED",
          "Too many login attempts... please try again later",
        );
      }

      // Determine tenant from header or body if needed. Usually SaaS apps need a way to know the tenant for login,
      // or they lookup by email globally. Assuming header for now.
      const tenantId = request.headers["x-tenant-id"] as string;
      if (!tenantId) {
        return sendBadRequest(reply, "MISSING_TENANT", "Tenant ID required");
      }

      const body = CustomerLoginSchema.parse(request.body);
      const result = await CustomerService.login(
        tenantId,
        body,
        fastify.jwt.sign.bind(fastify.jwt),
      );

      if (result.error === "UNAUTHORIZED") {
        return sendUnauthorized(reply, "UNAUTHORIZED", result.message);
      }

      const { customer, token } = result.data!;

      await loginBruteForceLimiter.reset(request.ip);

      return sendSuccess(reply, {
        token,
        customer: {
          id: customer.id,
          email: customer.email,
          firstName: customer.firstName,
          lastName: customer.lastName,
        },
      });
    },
  );

  // POST /api/v1/client/portal/auth/register
  fastify.post(
    "/auth/register",
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      const tenantId = request.headers["x-tenant-id"] as string;
      if (!tenantId) {
        return sendBadRequest(reply, "MISSING_TENANT", "Tenant ID required");
      }

      const body = CustomerRegisterSchema.parse(request.body);
      const result = await CustomerService.register(tenantId, body);

      if (result.error === "CONFLICT") {
        return sendConflict(reply, "CONFLICT", result.message);
      }

      return sendSuccess(reply, {
        id: result.data!.id,
        email: result.data!.email,
      });
    },
  );
};
