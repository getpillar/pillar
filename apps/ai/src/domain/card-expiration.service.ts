import { prisma } from "@pillar/database";
import { logger } from "../common/logger.js";

/**
 * Calculates card expiration Date based on severity default TTLs or explicit expiresInDays parameter.
 * Default TTLs:
 * - critical / high: 7 days
 * - medium: 14 days
 * - low / info: 30 days
 */
export function calculateCardExpiration(
  severity: string,
  expiresInDays?: number,
): Date {
  let days = expiresInDays;

  if (!days || days <= 0) {
    switch (severity) {
      case "critical":
      case "high":
        days = 7;
        break;
      case "medium":
        days = 14;
        break;
      case "low":
      case "info":
      default:
        days = 30;
        break;
    }
  }

  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

/**
 * Sweeps all pending_review Intelligence Cards that have passed their expiresAt deadline and marks them expired.
 */
export async function autoResolveExpiredCards(): Promise<{
  expiredCount: number;
}> {
  try {
    const now = new Date();
    const result = await prisma.intelligenceCard.updateMany({
      where: {
        status: "pending_review",
        expiresAt: {
          lte: now,
        },
      },
      data: {
        status: "expired",
      },
    });

    if (result.count > 0) {
      logger.info(
        { expiredCount: result.count, timestamp: now.toISOString() },
        "[PillarAI] Auto-resolved expired pending Intelligence Cards",
      );
    }

    return { expiredCount: result.count };
  } catch (err) {
    logger.error(
      { err },
      "[PillarAI] Failed to auto-resolve expired Intelligence Cards",
    );
    return { expiredCount: 0 };
  }
}
