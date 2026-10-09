import crypto, { createHash } from "node:crypto";
import { authConfig } from "@pillar/config";
import type { PrismaClient } from "@pillar/database";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function parseDurationToMs(duration: string): number {
  const match = duration.trim().match(/^(\d+)([smhd])$/i);

  if (!match) {
    return 7 * 24 * 60 * 60 * 1000;
  }

  const valueMatch = match[1];
  const unitMatch = match[2];
  if (!valueMatch || !unitMatch) return 7 * 24 * 60 * 60 * 1000;

  const value = Number(valueMatch);
  const unit = unitMatch.toLowerCase();

  switch (unit) {
    case "s":
      return value * 1000;
    case "m":
      return value * 60 * 1000;
    case "h":
      return value * 60 * 60 * 1000;
    case "d":
      return value * 24 * 60 * 60 * 1000;
    default:
      return 7 * 24 * 60 * 60 * 1000;
  }
}

export async function issueRefreshToken(
  prisma: PrismaClient,
  userId: string,
  familyId?: string,
): Promise<string> {
  const refreshToken = crypto.randomBytes(64).toString("hex");
  const refreshTokenTtl = authConfig.refreshTokenExpiresIn;

  await prisma.refreshToken.create({
    data: {
      userId,
      token: hashToken(refreshToken),
      familyId: familyId || crypto.randomUUID(),
      expiresAt: new Date(Date.now() + parseDurationToMs(refreshTokenTtl)),
    },
  });

  return refreshToken;
}
