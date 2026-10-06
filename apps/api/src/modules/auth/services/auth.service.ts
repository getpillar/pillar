import * as argon2 from "argon2";
import { runInTransaction, prisma, type PrismaClient } from "@pillar/database";
import { logger } from "@/common/logger.js";
import type { Prisma } from "@pillar/database";
import { authConfig } from "@pillar/config";
import { PlanTier, SubscriptionStatus } from "@pillar/shared";
import { issueRefreshToken } from "@/common/utils/token.util.js";
import { TTLCache } from "@/common/utils/cache.util.js";

export { assertTenantSeatLimit } from "@/modules/invitations/services/invitation.service.js";

const userProfileCache = new TTLCache<UserWithMemberships>(60 * 1000);

export type UserWithMemberships = Prisma.UserGetPayload<{
  include: { memberships: { include: { tenant: true } } };
}>;

const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=65536,t=3,p=4$c29tZXJhbmRvbXNhbHQ$YXJnb24yaWRoYXNob3V0cHV0Zm9yZHVtbXk";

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
  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  if (existingUser) {
    logger.warn({ email }, "Registration failed: User already exists");
    return { error: "USER_EXISTS" };
  }

  const passwordHash = await argon2.hash(password);

  let retries = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      const result = await runInTransaction(async (tx) => {
        const user = await tx.user.create({
          data: { email, passwordHash, name },
        });

        const tenantSlug = await generateUniqueTenantSlug(tx, tenantName);

        const tenant = await tx.tenant.create({
          data: { name: tenantName, slug: tenantSlug },
        });

        await tx.tenantMembership.create({
          data: { tenantId: tenant.id, userId: user.id, role: "owner" },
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
  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      memberships: {
        include: { tenant: true },
        orderBy: { joinedAt: "asc" },
      },
    },
  });

  const passwordHashToCheck = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
  let validPassword = false;
  try {
    validPassword = await argon2.verify(passwordHashToCheck, password);
  } catch (err) {
    logger.error(err, "Error verifying password hash");
    validPassword = false;
  }

  if (!user || !user.passwordHash || !validPassword) {
    logger.warn({ email }, "Login failed: Invalid credentials");
    return { error: "INVALID_CREDENTIALS" };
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
) => {
  const storedToken = await prisma.refreshToken.findUnique({
    where: { token: hashedToken },
  });

  if (!storedToken) {
    return { error: "INVALID_TOKEN" };
  }

  // Token family tracking: if the token is already revoked, check if it's within the grace period.
  // Concurrently firing requests (e.g., multiple browser tabs or rapid API calls) may reuse the
  // previous token within a short window before the new cookie is stored.
  if (storedToken.revokedAt) {
    // If the entire family has been revoked (e.g., user logged out or family compromised),
    // immediately reject without allowing grace period.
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

  const user = await prisma.user.findUnique({
    where: { id: storedToken.userId },
    include: {
      memberships: {
        include: { tenant: true },
        orderBy: { joinedAt: "asc" },
      },
    },
  });

  if (!user) {
    return { error: "USER_NOT_FOUND" };
  }

  const defaultMembership = user.memberships[0];
  if (!defaultMembership) {
    return { error: "NO_TENANT" };
  }

  // Only set revokedAt if not already revoked (preserves original revocation timestamp to prevent sliding window exploits)
  if (!storedToken.revokedAt) {
    await prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: { revokedAt: new Date() },
    });
  }

  const accessToken = signJwt(
    { sub: user.id, tenantId: defaultMembership.tenantId },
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
      defaultMembership,
      familyId: storedToken.familyId,
      tokens: { accessToken, refreshToken: newRefreshToken, expiresIn: 900 },
    },
  };
};

export const getUserProfile = async (userId: string) => {
  const cachedUser = userProfileCache.get(userId);
  if (cachedUser !== undefined) {
    return { data: cachedUser };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      memberships: {
        include: { tenant: true },
        orderBy: { joinedAt: "asc" },
      },
    },
  });

  if (!user) {
    return { error: "USER_NOT_FOUND" };
  }

  userProfileCache.set(userId, user);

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
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      memberships: {
        include: { tenant: true },
        orderBy: { joinedAt: "asc" },
      },
    },
  });

  if (!user) {
    return { error: "USER_NOT_FOUND" as const };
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

  return {
    data: {
      tenantId: membership.tenantId,
      membership,
      tokens: { accessToken, expiresIn: 900 },
    },
  };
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
