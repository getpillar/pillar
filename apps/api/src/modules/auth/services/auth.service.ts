import * as argon2 from "argon2";
import { prisma } from "@pillar/database";
import type { Prisma } from "@pillar/database";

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

async function generateUniqueTenantSlug(tx: any, seed: string): Promise<string> {
  const baseSlug = slugifyTenantName(seed) || "workspace";
  let slug = baseSlug;
  let suffix = 1;

  while (await tx.tenant.findUnique({ where: { slug } })) {
    slug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  return slug;
}

export const registerUser = async ({
  email,
  password,
  name,
  tenantName,
}: Record<string, string>) => {
  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  if (existingUser) {
    return { error: "USER_EXISTS" };
  }

  const passwordHash = await argon2.hash(password);

  let retries = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      const result = await prisma.$transaction(async (tx) => {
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

        return { user, tenant };
      });

      return { data: result };
    } catch (error: any) {
      if (error.code === "P2002" && String(error.meta?.target).includes("slug")) {
        retries += 1;
        if (retries >= 3) throw error;
        continue;
      }
      throw error;
    }
  }
};

export const loginUser = async ({
  email,
  password,
}: Record<string, string>) => {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { memberships: { include: { tenant: true } } },
  });

  const passwordHashToCheck = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
  let validPassword = false;
  try {
    validPassword = await argon2.verify(passwordHashToCheck, password);
  } catch {
    validPassword = false;
  }

  if (!user || !user.passwordHash || !validPassword) {
    return { error: "INVALID_CREDENTIALS" };
  }

  const defaultMembership = user.memberships[0];
  if (!defaultMembership) {
    return { error: "NO_TENANT" };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  return { data: { user, defaultMembership } };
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

export const verifyRefreshToken = async (hashedToken: string) => {
  const storedToken = await prisma.refreshToken.findUnique({
    where: { token: hashedToken },
  });

  if (!storedToken) {
    return { error: "INVALID_TOKEN" };
  }

  // Token family tracking: if the token is already revoked, it means it's being reused.
  // This indicates a potential token theft. Revoke all tokens in the family.
  if (storedToken.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { familyId: storedToken.familyId },
      data: { revokedAt: new Date() },
    });
    return { error: "INVALID_TOKEN" };
  }

  if (storedToken.expiresAt < new Date()) {
    return { error: "INVALID_TOKEN" };
  }

  const user = await prisma.user.findUnique({
    where: { id: storedToken.userId },
    include: { memberships: true },
  });

  if (!user) {
    return { error: "USER_NOT_FOUND" };
  }

  const defaultMembership = user.memberships[0];
  if (!defaultMembership) {
    return { error: "NO_TENANT" };
  }

  await prisma.refreshToken.update({
    where: { id: storedToken.id },
    data: { revokedAt: new Date() },
  });

  return { data: { user, defaultMembership, familyId: storedToken.familyId } };
};

export const getUserProfile = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { memberships: { include: { tenant: true } } },
  });

  if (!user) {
    return { error: "USER_NOT_FOUND" };
  }

  return { data: user };
};
