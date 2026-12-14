import type { FastifyPluginAsync } from "fastify";
import rateLimit from "@fastify/rate-limit";
import { Role } from "@pillar/shared";
import {
  RateLimiter,
  enforceRateLimit,
  AccountLockoutTracker,
  buildAccountLockoutKey,
  enforceAccountLockout,
  recordAccountLockoutFailure,
} from "@/common/utils/rate-limiter.util.js";
import { hashToken, parseDurationToMs } from "@/common/utils/token.util.js";
import { redis } from "@/common/redis.js";
import { serverConfig, authConfig } from "@pillar/config";
import { validatorCompiler } from "fastify-type-provider-zod";
import { requireAuth } from "@/plugins/auth-guard.plugin.js";
import * as AuthService from "@/modules/auth/services/auth.service.js";
import type { UserWithMemberships } from "@/modules/auth/services/auth.service.js";
import {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  switchTenantSchema,
  createOrganizationSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "@/modules/auth/schemas/auth.schemas.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendUnauthorized,
  sendForbidden,
  sendConflict,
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
  get maxAge(): number {
    return Math.floor(
      parseDurationToMs(authConfig.refreshTokenExpiresIn) / 1000,
    );
  },
};

export const loginBruteForceLimiter = new RateLimiter(
  5,
  5 * 60 * 1000,
  "rl:auth:login:",
  { failClosed: true },
); // 5 attempts per 5 minutes per IP (fails closed with 503 if Redis unavailable)
export const loginAccountLockout = new AccountLockoutTracker(
  "rl:auth:acct-lock:",
  { failClosed: true },
); // Per-account exponential lockout (fails closed with 503 if Redis unavailable)
const passwordResetLimiter = new RateLimiter(
  5,
  10 * 60 * 1000,
  "rl:auth:password-reset:",
  { failClosed: true },
); // 5 reset requests per 10 minutes per IP (fails closed with 503 if Redis unavailable)

export const authRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.setValidatorCompiler(validatorCompiler);

  await fastify.register(rateLimit, {
    ...(!serverConfig.isTest ? { redis } : {}),
    max: 100,
    timeWindow: "15 minutes",
    allowList: serverConfig.isTest ? () => true : undefined,
    keyGenerator: (request) => request.ip || "",
  });

  fastify.post(
    "/register",
    {
      schema: {
        body: registerSchema,
      },
    },
    async (request, reply) => {
      const body = registerSchema.parse(request.body);

      const result = await AuthService.registerUser(
        body,
        fastify.jwt.sign.bind(fastify.jwt),
      );

      if (result.error === "USER_EXISTS") {
        return sendConflict(reply, "USER_EXISTS", "User already exists");
      }

      if (!result.data) {
        return sendBadRequest(
          reply,
          "INTERNAL_ERROR",
          "Failed to register user",
        );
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
    },
  );

  fastify.post(
    "/login",
    {
      schema: {
        body: loginSchema,
      },
      config: {
        rateLimit: {
          max: 5,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      if (
        !(await enforceRateLimit(
          loginBruteForceLimiter,
          request.ip,
          reply,
          "TOO_MANY_REQUESTS",
          "Too many login attempts — please try again later",
        ))
      ) {
        return;
      }

      const body = loginSchema.parse(request.body);
      // User.email is globally unique (single password across memberships), so key by
      // normalized email so attackers cannot evade lockout by omitting/varying tenantId.
      const accountKey = buildAccountLockoutKey(body.email);

      if (
        !(await enforceAccountLockout(
          loginAccountLockout,
          accountKey,
          reply,
          "TOO_MANY_REQUESTS",
        ))
      ) {
        return;
      }

      const result = await AuthService.loginUser(
        body,
        fastify.jwt.sign.bind(fastify.jwt),
      );

      if (result.error === "INVALID_CREDENTIALS") {
        if (
          !(await recordAccountLockoutFailure(
            loginAccountLockout,
            accountKey,
            reply,
          ))
        ) {
          return;
        }
        return sendUnauthorized(
          reply,
          "INVALID_CREDENTIALS",
          "Invalid email or password",
        );
      }

      if (result.error === "ACCOUNT_DEACTIVATED") {
        return sendForbidden(
          reply,
          "ACCOUNT_DEACTIVATED",
          "Account has been deactivated. Please contact your administrator.",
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

      await Promise.all([
        loginBruteForceLimiter.reset(request.ip),
        loginAccountLockout.reset(accountKey),
      ]);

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
      schema: {
        body: refreshTokenSchema,
      },
      config: {
        rateLimit: {
          max: 60,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      const body =
        (request.body as
          | { refreshToken?: string; tenantId?: string }
          | undefined
          | null) ?? {};
      const refreshToken = request.cookies.refreshToken || body?.refreshToken;
      const targetTenantId =
        (request.headers["x-tenant-id"] as string | undefined) ||
        body?.tenantId;

      if (!refreshToken) {
        return sendBadRequest(reply, "MISSING_TOKEN", "Refresh token required");
      }

      const hashedToken = hashToken(refreshToken);
      const result = await AuthService.verifyRefreshToken(
        hashedToken,
        fastify.jwt.sign.bind(fastify.jwt),
        targetTenantId,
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

      if (result.error === "ACCOUNT_DEACTIVATED") {
        return sendUnauthorized(
          reply,
          "ACCOUNT_DEACTIVATED",
          "Account has been deactivated",
        );
      }

      if (result.error === "TENANT_ACCESS_DENIED") {
        return sendForbidden(
          reply,
          "TENANT_ACCESS_DENIED",
          "User has no active membership in requested organization",
        );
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
    const body = (request.body as { refreshToken?: string } | undefined) ?? {};
    const refreshToken = request.cookies.refreshToken || body.refreshToken;

    if (refreshToken) {
      const hashedToken = hashToken(refreshToken);
      await AuthService.revokeRefreshTokenFamily(hashedToken);
    }

    reply.clearCookie("refreshToken", cookieOptions);

    return sendSuccess(reply, { loggedOut: true });
  });

  fastify.get(
    "/me",
    {
      preHandler: [requireAuth],
      config: {
        rateLimit: {
          max: 60,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      await request.jwtVerify();
      const decoded = request.user as
        | { sub?: string; tenantId?: string; type?: string }
        | undefined;

      if (decoded?.type && decoded.type !== "employee") {
        return sendForbidden(
          reply,
          "FORBIDDEN",
          "Portal tokens are not allowed on this route",
        );
      }

      const userId = request.userId || decoded?.sub;
      const activeTenantId =
        request.tenantId ||
        (request.headers["x-tenant-id"] as string | undefined) ||
        decoded?.tenantId;

      if (!userId) {
        return sendUnauthorized(reply, "UNAUTHORIZED", "Not authenticated");
      }

      const result = await AuthService.getUserProfile(userId);

      if (result.error === "USER_NOT_FOUND" || !result.data) {
        return sendNotFound(reply, "User");
      }

      const user = result.data;
      const activeMembership =
        user.memberships.find((m) => m.tenantId === activeTenantId) ||
        user.memberships[0];

      return sendSuccess(reply, {
        id: user.id,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
        phone: user.phone,
        isActive: user.isActive,
        currentTenantId: activeMembership?.tenantId ?? null,
        currentRole: request.userRole ?? activeMembership?.role ?? null,
        permissions: request.userPermissions ?? [],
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
      preHandler: [requireAuth],
      schema: {
        body: switchTenantSchema,
      },
      config: {
        rateLimit: {
          max: 20,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      await request.jwtVerify();
      const decoded = request.user as
        | { sub?: string; type?: string }
        | undefined;

      if (decoded?.type && decoded.type !== "employee") {
        return sendForbidden(
          reply,
          "FORBIDDEN",
          "Portal tokens are not allowed on this route",
        );
      }

      const userId = request.userId || decoded?.sub;

      if (!userId) {
        return sendUnauthorized(reply, "UNAUTHORIZED", "Not authenticated");
      }

      const { tenantId } = switchTenantSchema.parse(request.body);

      const result = await AuthService.switchTenant(
        userId,
        tenantId,
        fastify.jwt.sign.bind(fastify.jwt),
      );

      if (result.error === "USER_NOT_FOUND") {
        return sendUnauthorized(reply, "USER_NOT_FOUND", "User not found");
      }

      if (result.error === "ACCOUNT_DEACTIVATED") {
        return sendForbidden(
          reply,
          "ACCOUNT_DEACTIVATED",
          "Account has been deactivated",
        );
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

  fastify.post(
    "/organization",
    {
      preHandler: [requireAuth],
      schema: {
        body: createOrganizationSchema,
      },
      config: {
        rateLimit: {
          max: 60,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      await request.jwtVerify();
      const decoded = request.user as
        | { sub?: string; type?: string }
        | undefined;

      if (decoded?.type && decoded.type !== "employee") {
        return sendForbidden(
          reply,
          "FORBIDDEN",
          "Portal tokens are not allowed on this route",
        );
      }

      const userId = request.userId || decoded?.sub;

      if (!userId) {
        return sendUnauthorized(reply, "UNAUTHORIZED", "Not authenticated");
      }

      const body = createOrganizationSchema.parse(request.body);

      const result = await AuthService.createTenantForUser(
        userId,
        body.name,
        fastify.jwt.sign.bind(fastify.jwt),
      );

      if (result.error === "USER_NOT_FOUND") {
        return sendNotFound(reply, "User");
      }

      if (result.error === "ACCOUNT_DEACTIVATED") {
        return sendForbidden(
          reply,
          "ACCOUNT_DEACTIVATED",
          "Account has been deactivated",
        );
      }

      if (!result.data) {
        return sendBadRequest(
          reply,
          "INTERNAL_ERROR",
          "Failed to create organization",
        );
      }

      reply.setCookie(
        "refreshToken",
        result.data.tokens.refreshToken,
        cookieOptions,
      );

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/change-password",
    {
      preHandler: [requireAuth],
      schema: {
        body: changePasswordSchema,
      },
      config: {
        rateLimit: {
          max: 5,
          timeWindow: "5 minutes",
        },
      },
    },
    async (request, reply) => {
      await request.jwtVerify();
      const decoded = request.user as
        | { sub?: string; tenantId?: string; type?: string }
        | undefined;

      if (decoded?.type && decoded.type !== "employee") {
        return sendForbidden(
          reply,
          "FORBIDDEN",
          "Portal tokens are not allowed on this route",
        );
      }

      const userId = request.userId || decoded?.sub;
      const tenantId = request.tenantId || decoded?.tenantId;

      if (!userId) {
        return sendUnauthorized(reply, "UNAUTHORIZED", "Not authenticated");
      }

      const body = changePasswordSchema.parse(request.body);

      const result = await AuthService.changePassword(
        userId,
        body.currentPassword,
        body.newPassword,
        tenantId,
      );

      if (result.error === "INVALID_CREDENTIALS") {
        return sendUnauthorized(
          reply,
          "INVALID_CREDENTIALS",
          "Current password is incorrect",
        );
      }

      if (result.error === "ACCOUNT_DEACTIVATED") {
        return sendForbidden(
          reply,
          "ACCOUNT_DEACTIVATED",
          "Account has been deactivated",
        );
      }

      if (result.error === "USER_NOT_FOUND") {
        return sendNotFound(reply, "User");
      }

      reply.clearCookie("refreshToken", cookieOptions);

      return sendSuccess(reply, {
        message:
          "Password updated successfully. Please log in with your new password.",
      });
    },
  );

  fastify.post(
    "/forgot-password",
    {
      schema: {
        body: forgotPasswordSchema,
      },
      config: {
        rateLimit: {
          max: 5,
          timeWindow: "10 minutes",
        },
      },
    },
    async (request, reply) => {
      if (
        !(await enforceRateLimit(
          passwordResetLimiter,
          request.ip,
          reply,
          "TOO_MANY_REQUESTS",
          "Too many password reset attempts. Please try again later.",
        ))
      ) {
        return;
      }

      const body = forgotPasswordSchema.parse(request.body);

      const result = await AuthService.requestPasswordReset(body.email);

      return sendSuccess(reply, {
        message:
          "If an account exists with that email, password reset instructions have been dispatched.",
        ...(result.resetToken ? { resetToken: result.resetToken } : {}),
      });
    },
  );

  fastify.post(
    "/reset-password",
    {
      schema: {
        body: resetPasswordSchema,
      },
      config: {
        rateLimit: {
          max: 5,
          timeWindow: "10 minutes",
        },
      },
    },
    async (request, reply) => {
      if (
        !(await enforceRateLimit(
          passwordResetLimiter,
          request.ip,
          reply,
          "TOO_MANY_REQUESTS",
          "Too many password reset attempts. Please try again later.",
        ))
      ) {
        return;
      }

      const body = resetPasswordSchema.parse(request.body);

      const result = await AuthService.resetPassword(body.token, body.password);

      if (result.error === "INVALID_OR_EXPIRED_TOKEN") {
        return sendBadRequest(
          reply,
          "INVALID_OR_EXPIRED_TOKEN",
          "Password reset token is invalid or has expired",
        );
      }

      reply.clearCookie("refreshToken", cookieOptions);

      return sendSuccess(reply, {
        message:
          "Password reset successfully. Please log in with your new password.",
      });
    },
  );
};
