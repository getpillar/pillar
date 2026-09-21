import type { FastifyPluginAsync } from "fastify";

import { z } from "zod";
import rateLimit from "@fastify/rate-limit";
import { Role, SwitchTenantSchema } from "@pillar/shared";
import { RateLimiter } from "@/common/utils/rate-limiter.util.js";
import { hashToken } from "@/common/utils/token.util.js";
import { redis } from "@/common/redis.js";
import { serverConfig } from "@pillar/config";
import * as AuthService from "@/modules/auth/services/auth.service.js";
import type { UserWithMemberships } from "@/modules/auth/services/auth.service.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendUnauthorized,
  sendForbidden,
  sendConflict,
  sendTooManyRequests,
} from "@/common/utils/response.util.js";

export const isSecureCookie = (env?: string): boolean => {
  if (env !== undefined) {
    return env === "production" || env === "staging";
  }
  const currentEnv = process.env.NODE_ENV || serverConfig.nodeEnv;
  return (
    serverConfig.isProd ||
    serverConfig.isStaging ||
    currentEnv === "production" ||
    currentEnv === "staging"
  );
};

export const cookieOptions = {
  httpOnly: true,
  get secure(): boolean {
    return isSecureCookie();
  },
  sameSite: "strict" as const,
  path: "/api/v1/auth",
};

const loginBruteForceLimiter = new RateLimiter(5, 5 * 60 * 1000); // 5 attempts per 5 minutes per IP

const registerSchema = z.object({
  email: z.string().email(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/[0-9]/, "Password must contain at least one number")
    .regex(
      /[^a-zA-Z0-9]/,
      "Password must contain at least one special character",
    ),
  name: z.string().min(2),
  tenantName: z.string().min(2),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
  tenantId: z.string().uuid().optional(),
});

export const authRoutes: FastifyPluginAsync = async (fastify) => {
  await fastify.register(rateLimit, {
    ...(!serverConfig.isTest ? { redis } : {}),
    max: 100,
    timeWindow: "15 minutes",
    allowList: serverConfig.isTest ? () => true : undefined,
    keyGenerator: (request) => request.ip || "",
  });

  fastify.post("/register", async (request, reply) => {
    const body = registerSchema.parse(request.body);

    const result = await AuthService.registerUser(
      body,
      fastify.jwt.sign.bind(fastify.jwt),
    );

    if (result.error === "USER_EXISTS") {
      return sendConflict(reply, "USER_EXISTS", "User already exists");
    }

    if (!result.data) {
      return sendBadRequest(reply, "INTERNAL_ERROR", "Failed to register user");
    }

    const { user, tenant, tokens } = result.data;

    reply.setCookie("refreshToken", tokens.refreshToken, cookieOptions);

    return sendCreated(reply, {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        memberships: [
          {
            tenantId: tenant.id,
            tenantName: tenant.name,
            role: Role.Owner,
          },
        ],
      },
      tenantId: tenant.id,
      tokens: {
        accessToken: tokens.accessToken,
        expiresIn: tokens.expiresIn,
      },
    });
  });

  fastify.post(
    "/login",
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
          "TOO_MANY_REQUESTS",
          "Too many login attempts — please try again later",
        );
      }

      const body = loginSchema.parse(request.body);

      const result = await AuthService.loginUser(
        body,
        fastify.jwt.sign.bind(fastify.jwt),
      );

      if (result.error === "INVALID_CREDENTIALS") {
        return sendUnauthorized(
          reply,
          "INVALID_CREDENTIALS",
          "Invalid email or password",
        );
      }

      if (result.error === "NO_TENANT" || !result.data) {
        return sendForbidden(
          reply,
          "NO_TENANT",
          "User has no associated tenant",
        );
      }

      const { user, tokens } = result.data;

      await loginBruteForceLimiter.reset(request.ip);

      reply.setCookie("refreshToken", tokens.refreshToken, cookieOptions);

      return sendSuccess(reply, {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          memberships: user.memberships.map((m) => ({
            tenantId: m.tenantId,
            tenantName: m.tenant.name,
            role: m.role,
          })),
        },
        tokens: {
          accessToken: tokens.accessToken,
          expiresIn: tokens.expiresIn,
        },
      });
    },
  );

  fastify.post(
    "/refresh",
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      const refreshToken = request.cookies.refreshToken;
      if (!refreshToken) {
        return sendBadRequest(reply, "MISSING_TOKEN", "Refresh token required");
      }

      const hashedToken = hashToken(refreshToken);
      const result = await AuthService.verifyRefreshToken(
        hashedToken,
        fastify.jwt.sign.bind(fastify.jwt),
      );

      if (result.error === "INVALID_TOKEN") {
        return sendUnauthorized(
          reply,
          "INVALID_TOKEN",
          "Invalid or expired refresh token",
        );
      }

      if (result.error === "USER_NOT_FOUND") {
        return sendUnauthorized(reply, "USER_NOT_FOUND", "User not found");
      }

      if (result.error === "NO_TENANT" || !result.data) {
        return sendForbidden(
          reply,
          "NO_TENANT",
          "User has no associated tenant",
        );
      }

      const { tokens } = result.data;

      reply.setCookie("refreshToken", tokens.refreshToken, cookieOptions);

      return sendSuccess(reply, {
        accessToken: tokens.accessToken,
        expiresIn: tokens.expiresIn,
      });
    },
  );

  fastify.post("/logout", async (request, reply) => {
    const refreshToken = request.cookies.refreshToken;
    if (!refreshToken) {
      return sendBadRequest(reply, "MISSING_TOKEN", "Refresh token required");
    }

    const hashedToken = hashToken(refreshToken);
    await AuthService.revokeRefreshTokenFamily(hashedToken);

    reply.clearCookie("refreshToken", cookieOptions);

    return sendSuccess(reply, undefined);
  });

  fastify.get(
    "/me",
    {
      config: {
        rateLimit: {
          max: 60,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      await request.jwtVerify();
      const userId = request.userId;

      if (!userId) {
        return sendUnauthorized(reply, "UNAUTHORIZED", "Not authenticated");
      }

      const result = await AuthService.getUserProfile(userId);

      if (result.error === "USER_NOT_FOUND" || !result.data) {
        return sendNotFound(reply, "User");
      }

      const user = result.data;

      return sendSuccess(reply, {
        id: user.id,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
        memberships: user.memberships.map(
          (m: UserWithMemberships["memberships"][number]) => ({
            tenantId: m.tenantId,
            tenantName: m.tenant.name,
            tenantSlug: m.tenant.slug,
            role: m.role,
          }),
        ),
      });
    },
  );

  fastify.post(
    "/switch-tenant",
    {
      config: {
        rateLimit: {
          max: 20,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      await request.jwtVerify();
      const userId = request.userId;

      if (!userId) {
        return sendUnauthorized(reply, "UNAUTHORIZED", "Not authenticated");
      }

      const { tenantId } = SwitchTenantSchema.parse(request.body);

      const result = await AuthService.switchTenant(
        userId,
        tenantId,
        fastify.jwt.sign.bind(fastify.jwt),
      );

      if (result.error === "USER_NOT_FOUND") {
        return sendUnauthorized(reply, "USER_NOT_FOUND", "User not found");
      }

      if (result.error === "TENANT_ACCESS_DENIED" || !result.data) {
        return sendForbidden(
          reply,
          "TENANT_ACCESS_DENIED",
          "User has no active membership in the requested organization",
        );
      }

      return sendSuccess(reply, result.data);
    },
  );
};
