import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
import fp from "fastify-plugin";
import {
  sendForbidden,
  sendUnauthorized,
  sendBadRequest,
  sendTooManyRequests,
} from "@/common/utils/response.util.js";

import { RateLimiter } from "@/common/utils/rate-limiter.util.js";

// Allow 2000 JWT verifications per minute per IP (a generous baseline)
const jwtVerifyLimiter = new RateLimiter(2000, 60 * 1000, "rl:auth:jwt:");

/**
 * Standalone preHandler hook for verifying JWT authentication and portal token isolation.
 *
 * Enforces:
 *  1. Rate limiting against DoS prior to running cryptographic verify.
 *  2. JWT signature & expiration check.
 *  3. Token type validation (blocks subcontractor / customer portal tokens from internal API routes).
 */
export const requireAuth = async (
  request: FastifyRequest,
  reply: FastifyReply,
) => {
  // Explicit DoS protection before entering the cryptographic verify block
  if (!(await jwtVerifyLimiter.check(request.ip))) {
    return sendTooManyRequests(reply, "RATE_LIMITED", "Too many requests");
  }

  try {
    const rawToken = request.ticketAuth
      ? request.ticketAuth.replace(/^Bearer\s+/i, "")
      : undefined;

    const decoded = rawToken
      ? await request.server.jwt.verify<{ type?: string }>(rawToken)
      : await request.jwtVerify<{ type?: string }>();

    if (
      decoded &&
      (decoded.type === "subcontractor" ||
        decoded.type === "customer" ||
        (decoded.type !== undefined && decoded.type !== "employee"))
    ) {
      return sendForbidden(
        reply,
        "FORBIDDEN",
        "Portal tokens are not allowed on this route",
      );
    }
  } catch {
    return sendUnauthorized(reply, "UNAUTHORIZED", "Authentication required");
  }
};

/**
 * Shared authentication guard plugin.
 *
 * Registers:
 *  1. A scoped rate limit — throttles abusive clients *before* any
 *     expensive auth work runs (60 req/min per IP by default).
 *  2. A preHandler hook that verifies the JWT and ensures a tenant
 *     context exists on the request.
 *
 * Register this plugin on the Fastify scope that contains all
 * protected routes. Auth routes (login, register, refresh) and
 * other public routes must NOT be registered in this scope.
 */
const authGuardAsync: FastifyPluginAsync = async (fastify) => {
  // Rate limiting is now handled globally in app.ts with tenant awareness.
  fastify.addHook("preHandler", async (request, reply) => {
    const authFailure = await requireAuth(request, reply);
    if (authFailure) return authFailure;

    if (!request.tenantId) {
      return sendBadRequest(reply, "NO_TENANT", "Tenant context required");
    }
  });
};

export const authGuardPlugin = fp(authGuardAsync, {
  name: "auth-guard-plugin",
});
