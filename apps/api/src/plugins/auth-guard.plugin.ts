import type { FastifyPluginAsync } from "fastify";
import fp from "fastify-plugin";

import { RateLimiter } from "../common/utils/rate-limiter.util.js";

// Allow 2000 JWT verifications per minute per IP (a generous baseline)
const jwtVerifyLimiter = new RateLimiter(2000, 60 * 1000);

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
  // ── JWT + tenant verification ──
  fastify.addHook("preHandler", async (request, reply) => {
    // Explicit DoS protection before entering the cryptographic verify block
    if (!jwtVerifyLimiter.check(request.ip)) {
      return reply.status(429).send({
        success: false,
        error: { code: "RATE_LIMITED", message: "Too many requests" },
      });
    }

    try {
      const decoded = await request.jwtVerify<{ type?: string }>();
      if (decoded && decoded.type === "subcontractor") {
        return reply.status(403).send({
          success: false,
          error: {
            code: "FORBIDDEN",
            message: "Subcontractor tokens are not allowed on this route",
          },
        });
      }
    } catch {
      return reply.status(401).send({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication required",
        },
      });
    }

    if (!request.tenantId) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "NO_TENANT",
          message: "Tenant context required",
        },
      });
    }
  });
};

export const authGuardPlugin = fp(authGuardAsync, {
  name: "auth-guard-plugin",
});
