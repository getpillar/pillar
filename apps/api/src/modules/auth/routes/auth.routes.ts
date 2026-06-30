import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import rateLimit from "@fastify/rate-limit";
import { RateLimiter } from "../../../common/utils/rate-limiter.util.js";
import { TTLCache } from "../../../common/utils/cache.util.js";
import {
  hashToken,
  issueRefreshToken,
} from "../../../common/utils/token.util.js";
import * as AuthService from "../services/auth.service.js";
import type { UserWithMemberships } from "../services/auth.service.js";

const loginBruteForceLimiter = new RateLimiter(5, 5 * 60 * 1000); // 5 attempts per 5 minutes per IP
const userProfileCache = new TTLCache<UserWithMemberships | null>(60 * 1000); // 1 minute cache for /me queries

const registerSchema = z.object({
  email: z.string().email(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
    .regex(/[a-z]/, "Password must contain at least one lowercase letter")
    .regex(/[0-9]/, "Password must contain at least one number")
    .regex(/[^a-zA-Z0-9]/, "Password must contain at least one special character"),
  name: z.string().min(2),
  tenantName: z.string().min(2),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

export const authRoutes: FastifyPluginAsync = async (fastify) => {
  await fastify.register(rateLimit, {
    max: 100,
    timeWindow: "15 minutes",
    keyGenerator: (request) => request.ip,
    errorResponseBuilder: () => ({
      success: false,
      error: {
        code: "RATE_LIMITED",
        message: "Too many requests — please try again later",
      },
    }),
  });

  fastify.post("/register", async (request, reply) => {
    const body = registerSchema.parse(request.body);

    const result = await AuthService.registerUser(body);

    if (result.error === "USER_EXISTS") {
      return reply.status(409).send({
        success: false,
        error: { code: "USER_EXISTS", message: "User already exists" },
      });
    }

    if (!result.data) {
      return reply.status(500).send({
        success: false,
        error: { code: "INTERNAL_ERROR", message: "Failed to register user" },
      });
    }

    const { user, tenant } = result.data;

    const accessToken = fastify.jwt.sign(
      { sub: user.id, tenantId: tenant.id },
      { expiresIn: process.env.JWT_EXPIRES_IN || "15m" },
    );
    const refreshToken = await issueRefreshToken(fastify.prisma, user.id);

    return reply.status(201).send({
      success: true,
      data: {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
        },
        tenantId: tenant.id,
        tokens: { accessToken, refreshToken, expiresIn: 900 },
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
      if (!loginBruteForceLimiter.check(request.ip)) {
        return reply.status(429).send({
          success: false,
          error: {
            code: "RATE_LIMITED",
            message: "Too many login attempts — please try again later",
          },
        });
      }

      const body = loginSchema.parse(request.body);

      const result = await AuthService.loginUser(body);

      if (result.error === "INVALID_CREDENTIALS") {
        return reply.status(401).send({
          success: false,
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Invalid email or password",
          },
        });
      }

      if (result.error === "NO_TENANT" || !result.data) {
        return reply.status(403).send({
          success: false,
          error: {
            code: "NO_TENANT",
            message: "User has no associated tenant",
          },
        });
      }

      const { user, defaultMembership } = result.data;

      const accessToken = fastify.jwt.sign(
        { sub: user.id, tenantId: defaultMembership.tenantId },
        { expiresIn: process.env.JWT_EXPIRES_IN || "15m" },
      );
      const refreshToken = await issueRefreshToken(fastify.prisma, user.id);

      loginBruteForceLimiter.reset(request.ip);

      return reply.send({
        success: true,
        data: {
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
          tokens: { accessToken, refreshToken, expiresIn: 900 },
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
    const { refreshToken } = request.body as { refreshToken?: string };
    if (!refreshToken) {
      return reply.status(400).send({
        success: false,
        error: { code: "MISSING_TOKEN", message: "Refresh token required" },
      });
    }

    const hashedToken = hashToken(refreshToken);
    const result = await AuthService.verifyRefreshToken(hashedToken);

    if (result.error === "INVALID_TOKEN") {
      return reply.status(401).send({
        success: false,
        error: {
          code: "INVALID_TOKEN",
          message: "Invalid or expired refresh token",
        },
      });
    }

    if (result.error === "USER_NOT_FOUND") {
      return reply.status(401).send({
        success: false,
        error: { code: "USER_NOT_FOUND", message: "User not found" },
      });
    }

    if (result.error === "NO_TENANT" || !result.data) {
      return reply.status(403).send({
        success: false,
        error: {
          code: "NO_TENANT",
          message: "User has no associated tenant",
        },
      });
    }

    const { user, defaultMembership, familyId } = result.data;

    const accessToken = fastify.jwt.sign(
      { sub: user.id, tenantId: defaultMembership.tenantId },
      { expiresIn: process.env.JWT_EXPIRES_IN || "15m" },
    );
    const newRefreshToken = await issueRefreshToken(fastify.prisma, user.id, familyId);

    return reply.send({
      success: true,
      data: { accessToken, refreshToken: newRefreshToken, expiresIn: 900 },
    });
  });

  fastify.post("/logout", async (request, reply) => {
    const { refreshToken } = request.body as { refreshToken?: string };
    if (!refreshToken) {
      return reply.status(400).send({
        success: false,
        error: { code: "MISSING_TOKEN", message: "Refresh token required" },
      });
    }

    const hashedToken = hashToken(refreshToken);
    await AuthService.revokeRefreshTokenFamily(hashedToken);

    return reply.send({ success: true });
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
        return reply.status(401).send({
          success: false,
          error: { code: "UNAUTHORIZED", message: "Not authenticated" },
        });
      }

      let user = userProfileCache.get(userId);

      if (!user) {
        const result = await AuthService.getUserProfile(userId);

        if (result.error === "USER_NOT_FOUND" || !result.data) {
          return reply.status(404).send({
            success: false,
            error: { code: "USER_NOT_FOUND", message: "User not found" },
          });
        }

        user = result.data;
        userProfileCache.set(userId, user);
      }

      return reply.send({
        success: true,
        data: {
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
        },
      });
    },
  );
};
