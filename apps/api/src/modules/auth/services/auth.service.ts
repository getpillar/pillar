import crypto from "node:crypto";
import * as argon2 from "argon2";
import {
  runInTransaction,
  withSystemRlsBypass,
  tenantContext,
  prisma,
  appendTamperEvidentAuditLog,
  type PrismaClient,
} from "@pillar/database";
import { logger } from "@/common/logger.js";
import type { Prisma } from "@pillar/database";
import { authConfig, serverConfig } from "@pillar/config";
import { Role, PlanTier, SubscriptionStatus } from "@pillar/shared";
import { issueRefreshToken, hashToken } from "@/common/utils/token.util.js";
import { redis } from "@/common/redis.js";
import {
  getCachedUserProfile,
  setCachedUserProfile,
  invalidateUserProfileCache,
  invalidateMembershipCache,
} from "@/common/services/auth-cache.service.js";
import { emailService } from "@/common/services/email.service.js";
import { notificationsQueue } from "@/common/queues.js";

export { assertTenantSeatLimit } from "@/modules/invitations/services/invitation.service.js";

export type UserWithMemberships = Prisma.UserGetPayload<{
  include: { memberships: { include: { tenant: true } } };
}>;

const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=65536,t=3,p=4$c29tZXJhbmRvbXNhbHQ$YXJnb24yaWRoYXNob3V0cHV0Zm9yZHVtbXk";

async function recordAuthAuditLog(params: {
  tenantId?: string;
  userId?: string;
  action: string;
  details?: Record<string, unknown>;
}) {
  if (!params.tenantId) return;
  try {
    if (typeof prisma.systemAuditLog?.create === "function") {
      await tenantContext.run(
        { tenantId: params.tenantId, userId: params.userId },
        () =>
          runInTransaction((tx) =>
            appendTamperEvidentAuditLog(tx, {
              tenantId: params.tenantId!,
              userId: params.userId ?? null,
              action: params.action,
              model: "User",
              recordId: params.userId || "system",
              newData: (params.details || {}) as Record<string, unknown>,
            }),
          ),
      );
    }
  } catch (err) {
    logger.warn({ err, params }, "Failed to record auth audit log");
  }
}

function slugifyTenantName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

async function generateUniqueTenantSlug(
  tx: Prisma.TransactionClient,
  seed: string,
): Promise<string> {
  const baseSlug = slugifyTenantName(seed) || "workspace";
  let slug = baseSlug;
  let suffix = 1;

  while (await tx.tenant.findUnique({ where: { slug } })) {
    slug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  return slug;
}

export const registerUser = async (
  {
    email,
    password,
    name,
    tenantName,
  }: {
    email: string;
    password: string;
    name: string;
    tenantName: string;
  },
  signJwt: (
    payload: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => string,
) => {
  const normalizedEmail = email.trim().toLowerCase();
  const existingUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (existingUser) {
    logger.warn(
      { email: normalizedEmail },
      "Registration failed: User already exists",
    );
    return { error: "USER_EXISTS" };
  }

  const passwordHash = await argon2.hash(password);

  let retries = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      const result = await runInTransaction(async (tx) => {
        const user = await tx.user.create({
          data: { email: normalizedEmail, passwordHash, name },
        });

        const tenantSlug = await generateUniqueTenantSlug(tx, tenantName);

        const tenant = await tx.tenant.create({
          data: { name: tenantName, slug: tenantSlug },
        });

        if (typeof tx.$executeRaw === "function") {
          await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenant.id}, true), set_config('app.current_user_id', ${user.id}, true);`;
        }

        await tx.tenantMembership.create({
          data: { tenantId: tenant.id, userId: user.id, role: Role.Owner },
        });

        if (tx.subscription && typeof tx.subscription.create === "function") {
          const customerId = `cus_mock_${tenant.id.replace(/-/g, "").slice(0, 14)}`;
          const periodStart = new Date();
          const periodEnd = new Date(
            new Date().setMonth(periodStart.getMonth() + 1),
          );

          await tx.subscription.create({
            data: {
              tenantId: tenant.id,
              stripeCustomerId: customerId,
              planTier: PlanTier.STARTER,
              status: SubscriptionStatus.TRIALING,
              seatLimit: 3,
              currentPeriodStart: periodStart,
              currentPeriodEnd: periodEnd,
              cancelAtPeriodEnd: false,
            },
          });
        }

        return { user, tenant };
      });

      logger.info(
        { userId: result.user.id, tenantId: result.tenant.id },
        "User registered successfully",
      );

      const accessToken = signJwt(
        { sub: result.user.id, tenantId: result.tenant.id },
        { expiresIn: authConfig.jwtExpiresIn },
      );
      const refreshToken = await issueRefreshToken(prisma, result.user.id);

      await recordAuthAuditLog({
        tenantId: result.tenant.id,
        userId: result.user.id,
        action: "USER_REGISTER",
        details: { email: normalizedEmail, tenantName },
      });

      return {
        data: {
          user: result.user,
          tenant: result.tenant,
          tokens: { accessToken, refreshToken, expiresIn: 900 },
        },
      };
    } catch (error: unknown) {
      if (
        (error as { code?: string; meta?: { target?: unknown } }).code ===
          "P2002" &&
        String(
          (error as { meta?: { target?: unknown } }).meta?.target,
        ).includes("slug")
      ) {
        retries += 1;
        if (retries >= 3) {
          logger.error(
            error,
            "Registration failed: Tenant slug generation exhausted retries",
          );
          throw error;
        }
        continue;
      }
      logger.error(error, "Error during user registration");
      throw error;
    }
  }
};

export const loginUser = async (
  {
    email,
    password,
    tenantId,
  }: {
    email: string;
    password: string;
    tenantId?: string;
  },
  signJwt: (
    payload: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => string,
) => {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await withSystemRlsBypass(() =>
    prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: {
        memberships: {
          include: { tenant: true },
          orderBy: { joinedAt: "asc" },
        },
      },
    }),
  );

  const passwordHashToCheck = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
  let validPassword = false;
  try {
    validPassword = await argon2.verify(passwordHashToCheck, password);
  } catch (err) {
    logger.error(err, "Error verifying password hash");
    validPassword = false;
  }

  if (!user || !user.passwordHash || !validPassword) {
    logger.warn(
      { email: normalizedEmail },
      "Login failed: Invalid credentials",
    );
    return { error: "INVALID_CREDENTIALS" };
  }

  if (user.isActive === false) {
    logger.warn({ userId: user.id }, "Login failed: Account is deactivated");
    return { error: "ACCOUNT_DEACTIVATED" };
  }

  const defaultMembership =
    (tenantId
      ? user.memberships.find((m) => m.tenantId === tenantId)
      : undefined) ?? user.memberships[0];

  if (!defaultMembership) {
    logger.warn(
      { userId: user.id },
      "Login failed: User has no tenant membership",
    );
    return { error: "NO_TENANT" };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  const accessToken = signJwt(
    { sub: user.id, tenantId: defaultMembership.tenantId },
    { expiresIn: authConfig.jwtExpiresIn },
  );
  const refreshToken = await issueRefreshToken(prisma, user.id);

  logger.info(
    { userId: user.id, tenantId: defaultMembership.tenantId },
    "User logged in successfully",
  );

  await recordAuthAuditLog({
    tenantId: defaultMembership.tenantId,
    userId: user.id,
    action: "USER_LOGIN",
    details: { email: normalizedEmail },
  });

  return {
    data: {
      user,
      defaultMembership,
      tokens: { accessToken, refreshToken, expiresIn: 900 },
    },
  };
};

export const revokeRefreshTokenFamily = async (hashedToken: string) => {
  const storedToken = await prisma.refreshToken.findUnique({
    where: { token: hashedToken },
  });

  if (!storedToken) {
    return { error: "INVALID_TOKEN" };
  }

  await prisma.refreshToken.updateMany({
    where: { familyId: storedToken.familyId },
    data: { revokedAt: new Date() },
  });

  return { success: true };
};

export const REFRESH_TOKEN_GRACE_PERIOD_MS = 10_000; // 10 seconds grace window for concurrent requests

export const verifyRefreshToken = async (
  hashedToken: string,
  signJwt: (
    payload: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => string,
  targetTenantId?: string,
) => {
  const storedToken = await prisma.refreshToken.findUnique({
    where: { token: hashedToken },
  });

  if (!storedToken) {
    return { error: "INVALID_TOKEN" };
  }

  // Token family tracking: if the token is already revoked, check if it's within the grace period.
  if (storedToken.revokedAt) {
    const hasActiveTokenInFamily =
      typeof prisma.refreshToken.findFirst === "function"
        ? await prisma.refreshToken.findFirst({
            where: { familyId: storedToken.familyId, revokedAt: null },
          })
        : true;

    if (!hasActiveTokenInFamily) {
      return { error: "INVALID_TOKEN" };
    }

    const timeSinceRevocation = Date.now() - storedToken.revokedAt.getTime();
    const isWithinGrace =
      timeSinceRevocation >= 0 &&
      timeSinceRevocation <= REFRESH_TOKEN_GRACE_PERIOD_MS;

    if (!isWithinGrace) {
      logger.warn(
        { familyId: storedToken.familyId, timeSinceRevocation },
        "Refresh token reuse detected outside grace period. Revoking token family.",
      );
      await prisma.refreshToken.updateMany({
        where: { familyId: storedToken.familyId },
        data: { revokedAt: new Date() },
      });
      return { error: "INVALID_TOKEN" };
    }

    logger.info(
      { familyId: storedToken.familyId, timeSinceRevocation },
      "Refresh token reuse within grace period. Permitting token refresh without family revocation.",
    );
  }

  if (storedToken.expiresAt < new Date()) {
    return { error: "INVALID_TOKEN" };
  }

  const user = await withSystemRlsBypass(() =>
    prisma.user.findUnique({
      where: { id: storedToken.userId },
      include: {
        memberships: {
          include: { tenant: true },
          orderBy: { joinedAt: "asc" },
        },
      },
    }),
  );

  if (!user) {
    return { error: "USER_NOT_FOUND" };
  }

  if (user.isActive === false) {
    logger.warn(
      { userId: user.id },
      "Refresh token attempted for deactivated user. Revoking token family.",
    );
    await prisma.refreshToken.updateMany({
      where: { familyId: storedToken.familyId },
      data: { revokedAt: new Date() },
    });
    return { error: "ACCOUNT_DEACTIVATED" };
  }

  let selectedMembership = user.memberships[0];
  if (targetTenantId) {
    const matched = user.memberships.find((m) => m.tenantId === targetTenantId);
    if (!matched) {
      logger.warn(
        { userId: user.id, targetTenantId },
        "Refresh token tenant mismatch: user is not a member of target tenant",
      );
      return { error: "TENANT_ACCESS_DENIED" };
    }
    selectedMembership = matched;
  }

  if (!selectedMembership) {
    return { error: "NO_TENANT" };
  }

  // Only set revokedAt if not already revoked
  if (!storedToken.revokedAt) {
    await prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: { revokedAt: new Date() },
    });
  }

  const accessToken = signJwt(
    { sub: user.id, tenantId: selectedMembership.tenantId },
    { expiresIn: authConfig.jwtExpiresIn },
  );
  const newRefreshToken = await issueRefreshToken(
    prisma,
    user.id,
    storedToken.familyId,
  );

  return {
    data: {
      user,
      defaultMembership: selectedMembership,
      familyId: storedToken.familyId,
      tokens: { accessToken, refreshToken: newRefreshToken, expiresIn: 900 },
    },
  };
};

export const getUserProfile = async (userId: string) => {
  const cachedUser = await getCachedUserProfile<UserWithMemberships>(userId);
  if (cachedUser !== undefined) {
    return { data: cachedUser };
  }

  const user = await tenantContext.run(
    { ...(tenantContext.getStore() ?? {}), userId },
    () =>
      prisma.user.findUnique({
        where: { id: userId },
        include: {
          memberships: {
            include: { tenant: true },
            orderBy: { joinedAt: "asc" },
          },
        },
      }),
  );

  if (!user) {
    return { error: "USER_NOT_FOUND" };
  }

  await setCachedUserProfile(userId, user);

  return { data: user };
};

export const switchTenant = async (
  userId: string,
  targetTenantId: string,
  signJwt: (
    payload: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => string,
) => {
  const user = await tenantContext.run(
    { ...(tenantContext.getStore() ?? {}), userId },
    () =>
      prisma.user.findUnique({
        where: { id: userId },
        include: {
          memberships: {
            include: { tenant: true },
            orderBy: { joinedAt: "asc" },
          },
        },
      }),
  );

  if (!user) {
    return { error: "USER_NOT_FOUND" as const };
  }

  if (user.isActive === false) {
    return { error: "ACCOUNT_DEACTIVATED" as const };
  }

  const membership = user.memberships.find(
    (m) => m.tenantId === targetTenantId,
  );
  if (!membership) {
    logger.warn(
      { userId, targetTenantId },
      "Switch tenant failed: User is not a member of target tenant",
    );
    return { error: "TENANT_ACCESS_DENIED" as const };
  }

  const accessToken = signJwt(
    { sub: user.id, tenantId: membership.tenantId },
    { expiresIn: authConfig.jwtExpiresIn },
  );

  logger.info(
    { userId, tenantId: membership.tenantId },
    "User switched tenant successfully",
  );

  await recordAuthAuditLog({
    tenantId: membership.tenantId,
    userId: user.id,
    action: "TENANT_SWITCH",
    details: { targetTenantId },
  });

  return {
    data: {
      tenantId: membership.tenantId,
      membership,
      tokens: { accessToken, expiresIn: 900 },
    },
  };
};

export const createTenantForUser = async (
  userId: string,
  tenantName: string,
  signJwt: (
    payload: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => string,
) => {
  const user = await tenantContext.run(
    { ...(tenantContext.getStore() ?? {}), userId },
    () =>
      prisma.user.findUnique({
        where: { id: userId },
        include: { memberships: { include: { tenant: true } } },
      }),
  );

  if (!user) {
    return { error: "USER_NOT_FOUND" as const };
  }

  if (user.isActive === false) {
    return { error: "ACCOUNT_DEACTIVATED" as const };
  }

  const result = await runInTransaction(async (tx) => {
    const tenantSlug = await generateUniqueTenantSlug(tx, tenantName);

    const tenant = await tx.tenant.create({
      data: { name: tenantName.trim(), slug: tenantSlug },
    });

    if (typeof tx.$executeRaw === "function") {
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenant.id}, true), set_config('app.current_user_id', ${user.id}, true);`;
    }

    await tx.tenantMembership.create({
      data: { tenantId: tenant.id, userId: user.id, role: Role.Owner },
    });

    if (tx.subscription && typeof tx.subscription.create === "function") {
      const customerId = `cus_mock_${tenant.id.replace(/-/g, "").slice(0, 14)}`;
      const periodStart = new Date();
      const periodEnd = new Date(
        new Date().setMonth(periodStart.getMonth() + 1),
      );

      await tx.subscription.create({
        data: {
          tenantId: tenant.id,
          stripeCustomerId: customerId,
          planTier: PlanTier.STARTER,
          status: SubscriptionStatus.TRIALING,
          seatLimit: 3,
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
        },
      });
    }

    return tenant;
  });

  await invalidateMembershipCache(userId, result.id);

  logger.info(
    { userId: user.id, tenantId: result.id },
    "Tenant created for user successfully",
  );

  const accessToken = signJwt(
    { sub: user.id, tenantId: result.id },
    { expiresIn: authConfig.jwtExpiresIn },
  );
  const refreshToken = await issueRefreshToken(prisma, user.id);

  await recordAuthAuditLog({
    tenantId: result.id,
    userId: user.id,
    action: "create_organization",
    details: { tenantName: result.name, tenantSlug: result.slug },
  });

  const updatedMemberships = await tenantContext.run(
    { ...(tenantContext.getStore() ?? {}), userId: user.id },
    () =>
      prisma.tenantMembership.findMany({
        where: { userId: user.id },
        include: { tenant: true },
      }),
  );

  return {
    data: {
      tenantId: result.id,
      tenant: {
        id: result.id,
        name: result.name,
        slug: result.slug,
      },
      tokens: {
        accessToken,
        refreshToken,
        expiresIn: 900,
      },
      memberships: updatedMemberships.map((m) => ({
        tenantId: m.tenantId,
        tenantName: m.tenant.name,
        tenantSlug: m.tenant.slug,
        role: m.role,
      })),
    },
  };
};

export const changePassword = async (
  userId: string,
  currentPassword: string,
  newPassword: string,
  tenantId?: string,
) => {
  const user = await tenantContext.run(
    { ...(tenantContext.getStore() ?? {}), userId },
    () =>
      prisma.user.findUnique({
        where: { id: userId },
        include: { memberships: true },
      }),
  );

  if (!user || !user.passwordHash) {
    return { error: "USER_NOT_FOUND" as const };
  }

  if (user.isActive === false) {
    return { error: "ACCOUNT_DEACTIVATED" as const };
  }

  let valid = false;
  try {
    valid = await argon2.verify(user.passwordHash, currentPassword);
  } catch (err) {
    logger.error(err, "Error verifying current password");
    valid = false;
  }

  if (!valid) {
    return { error: "INVALID_CREDENTIALS" as const };
  }

  const newPasswordHash = await argon2.hash(newPassword);

  await runInTransaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash: newPasswordHash },
    });

    // Revoke all existing refresh tokens to invalidate other active sessions
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  });

  await invalidateUserProfileCache(userId);

  const effectiveTenantId = tenantId || user.memberships[0]?.tenantId;
  await recordAuthAuditLog({
    tenantId: effectiveTenantId,
    userId,
    action: "PASSWORD_CHANGE",
    details: { timestamp: new Date().toISOString() },
  });

  logger.info({ userId }, "User password changed successfully");
  return { success: true };
};

export const requestPasswordReset = async (email: string) => {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await withSystemRlsBypass(() =>
    prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: { memberships: true },
    }),
  );

  if (!user || user.isActive === false) {
    // Avoid user enumeration by returning success
    logger.info(
      { email: normalizedEmail },
      "Password reset requested for nonexistent or deactivated user",
    );
    return { success: true };
  }

  const rawToken = crypto.randomBytes(32).toString("hex");
  const hashed = hashToken(rawToken);

  // Store in Redis with 1 hour TTL (3600 seconds)
  const redisKey = `pwd-reset:${hashed}`;
  try {
    await redis.set(redisKey, user.id, "EX", 3600);
  } catch (err) {
    logger.error(
      { err, userId: user.id },
      "Failed to store password reset token in Redis",
    );
    throw err;
  }

  logger.info(
    { userId: user.id, email: normalizedEmail },
    "Password reset token generated and stored in Redis",
  );

  const primaryTenantId = user.memberships[0]?.tenantId;
  await recordAuthAuditLog({
    tenantId: primaryTenantId,
    userId: user.id,
    action: "PASSWORD_RESET_REQUESTED",
    details: { email: normalizedEmail },
  });

  try {
    if (!serverConfig.isTest) {
      try {
        await notificationsQueue.add(
          "password-reset-email",
          {
            tenantId: primaryTenantId,
            userId: user.id,
            to: normalizedEmail,
            recipientName: user.name,
            resetToken: rawToken,
          },
          {
            attempts: 3,
            backoff: { type: "exponential", delay: 2000 },
            removeOnComplete: true,
            removeOnFail: { count: 100 },
          },
        );
      } catch (queueErr) {
        logger.warn(
          { err: queueErr, userId: user.id },
          "Failed to enqueue password reset email; falling back to direct dispatch",
        );
        await emailService.sendPasswordResetEmail({
          to: normalizedEmail,
          recipientName: user.name,
          resetToken: rawToken,
        });
      }
    } else {
      await emailService.sendPasswordResetEmail({
        to: normalizedEmail,
        recipientName: user.name,
        resetToken: rawToken,
      });
    }
  } catch (err) {
    logger.error(
      { err, userId: user.id, email: normalizedEmail },
      "Failed to dispatch password reset email",
    );
  }

  return {
    success: true,
    resetToken:
      serverConfig.isDev || serverConfig.isTest ? rawToken : undefined,
  };
};

export const resetPassword = async (token: string, newPassword: string) => {
  const hashed = hashToken(token);
  const redisKey = `pwd-reset:${hashed}`;
  const userId = await redis.get(redisKey);

  if (!userId) {
    return { error: "INVALID_OR_EXPIRED_TOKEN" as const };
  }

  const user = await tenantContext.run(
    { ...(tenantContext.getStore() ?? {}), userId },
    () =>
      prisma.user.findUnique({
        where: { id: userId },
        include: { memberships: true },
      }),
  );

  if (!user || user.isActive === false) {
    return { error: "INVALID_OR_EXPIRED_TOKEN" as const };
  }

  const newPasswordHash = await argon2.hash(newPassword);

  await runInTransaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash: newPasswordHash },
    });

    // Revoke all existing refresh tokens
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  });

  try {
    await redis.del(redisKey);
  } catch (err) {
    logger.warn(
      { err, redisKey },
      "Failed to delete password reset token from Redis",
    );
  }

  await invalidateUserProfileCache(userId);

  const primaryTenantId = user.memberships[0]?.tenantId;
  await recordAuthAuditLog({
    tenantId: primaryTenantId,
    userId,
    action: "PASSWORD_RESET_COMPLETED",
    details: { timestamp: new Date().toISOString() },
  });

  logger.info({ userId }, "Password reset completed successfully");
  return { success: true };
};

export interface TokenCleanupOptions {
  expiredBufferMs?: number; // default 7 days = 7 * 24 * 60 * 60 * 1000
  revokedBufferMs?: number; // default 1 day = 24 * 60 * 60 * 1000
}

/**
 * Prunes expired and revoked refresh tokens from the database.
 * Uses parameterized SQL execution ($executeRaw) to bypass softDeleteMiddleware
 * and perform a true physical row purge (hard delete) to keep table size bounded.
 */
export const cleanupExpiredRefreshTokens = async (
  db: PrismaClient = prisma,
  options?: TokenCleanupOptions,
): Promise<{ count: number }> => {
  const now = new Date();
  const expiredThreshold = new Date(
    now.getTime() - (options?.expiredBufferMs ?? 7 * 24 * 60 * 60 * 1000),
  );
  const revokedThreshold = new Date(
    now.getTime() - (options?.revokedBufferMs ?? 24 * 60 * 60 * 1000),
  );

  if (typeof db.$executeRaw === "function") {
    const affectedRows = await db.$executeRaw`
      DELETE FROM "refresh_tokens"
      WHERE "expiresAt" < ${expiredThreshold}
         OR ("revokedAt" IS NOT NULL AND "revokedAt" < ${revokedThreshold})
         OR ("deletedAt" IS NOT NULL AND "deletedAt" < ${revokedThreshold});
    `;
    const count = Number(affectedRows);
    logger.info(
      { count, expiredThreshold, revokedThreshold },
      "[Auth] Cleaned up expired/revoked refresh tokens",
    );
    return { count };
  }

  // Fallback for mock db in test environments lacking $executeRaw
  const result = await db.refreshToken.deleteMany({
    where: {
      OR: [
        { expiresAt: { lt: expiredThreshold } },
        { revokedAt: { not: null, lt: revokedThreshold } },
        { deletedAt: { not: null, lt: revokedThreshold } },
      ],
    },
  });

  logger.info(
    { count: result.count, expiredThreshold, revokedThreshold },
    "[Auth] Cleaned up expired/revoked refresh tokens (deleteMany fallback)",
  );
  return { count: result.count };
};
