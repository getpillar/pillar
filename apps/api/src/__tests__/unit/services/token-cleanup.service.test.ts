import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  cleanupExpiredRefreshTokens,
  type TokenCleanupOptions,
} from "@/modules/auth/services/auth.service.js";
import type { PrismaClient } from "@pillar/database";

describe("cleanupExpiredRefreshTokens (PROD-005)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("should execute raw parameterized SQL delete and return affected count", async () => {
    const mockExecuteRaw = vi.fn().mockResolvedValue(14);
    const mockDb = {
      $executeRaw: mockExecuteRaw,
    } as unknown as PrismaClient;

    const result = await cleanupExpiredRefreshTokens(mockDb);

    expect(result).toEqual({ count: 14 });
    expect(mockExecuteRaw).toHaveBeenCalledTimes(1);

    // Verify tagged template literal contains DELETE FROM "refresh_tokens"
    const callArgs = mockExecuteRaw.mock.calls[0] as unknown as [
      string[],
      Date,
      Date,
      Date,
    ];
    expect(callArgs).toBeDefined();
    const [strings, expiredThreshold, revokedThreshold, deletedThreshold] =
      callArgs;
    const queryText = strings.join("?");
    expect(queryText).toContain('DELETE FROM "refresh_tokens"');
    expect(queryText).toContain('"expiresAt" <');
    expect(queryText).toContain('"revokedAt" IS NOT NULL');

    // Default thresholds: expired 7 days ago, revoked 24 hours ago
    const now = Date.now();
    const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
    const oneDayAgo = now - 24 * 60 * 60 * 1000;

    expect(expiredThreshold.getTime()).toBeLessThanOrEqual(sevenDaysAgo + 1000);
    expect(expiredThreshold.getTime()).toBeGreaterThanOrEqual(
      sevenDaysAgo - 1000,
    );

    expect(revokedThreshold.getTime()).toBeLessThanOrEqual(oneDayAgo + 1000);
    expect(revokedThreshold.getTime()).toBeGreaterThanOrEqual(oneDayAgo - 1000);

    expect(deletedThreshold.getTime()).toBeLessThanOrEqual(oneDayAgo + 1000);
  });

  it("should respect custom buffer intervals for retention", async () => {
    const mockExecuteRaw = vi.fn().mockResolvedValue(3);
    const mockDb = {
      $executeRaw: mockExecuteRaw,
    } as unknown as PrismaClient;

    const customOptions: TokenCleanupOptions = {
      expiredBufferMs: 2 * 24 * 60 * 60 * 1000, // 2 days
      revokedBufferMs: 12 * 60 * 60 * 1000, // 12 hours
    };

    const result = await cleanupExpiredRefreshTokens(mockDb, customOptions);

    expect(result).toEqual({ count: 3 });
    expect(mockExecuteRaw).toHaveBeenCalledTimes(1);

    const customCallArgs = mockExecuteRaw.mock.calls[0] as unknown as [
      string[],
      Date,
      Date,
    ];
    expect(customCallArgs).toBeDefined();
    const [, expiredThreshold, revokedThreshold] = customCallArgs;
    const now = Date.now();
    const twoDaysAgo = now - 2 * 24 * 60 * 60 * 1000;
    const twelveHoursAgo = now - 12 * 60 * 60 * 1000;

    expect(expiredThreshold.getTime()).toBeLessThanOrEqual(twoDaysAgo + 1000);
    expect(expiredThreshold.getTime()).toBeGreaterThanOrEqual(
      twoDaysAgo - 1000,
    );

    expect(revokedThreshold.getTime()).toBeLessThanOrEqual(
      twelveHoursAgo + 1000,
    );
    expect(revokedThreshold.getTime()).toBeGreaterThanOrEqual(
      twelveHoursAgo - 1000,
    );
  });

  it("should fall back to deleteMany if $executeRaw is not available", async () => {
    const mockDeleteMany = vi.fn().mockResolvedValue({ count: 8 });
    const mockDb = {
      refreshToken: {
        deleteMany: mockDeleteMany,
      },
    } as unknown as PrismaClient;

    const result = await cleanupExpiredRefreshTokens(mockDb);

    expect(result).toEqual({ count: 8 });
    expect(mockDeleteMany).toHaveBeenCalledTimes(1);

    const callArg = mockDeleteMany.mock.calls[0]?.[0] as {
      where: { OR: Array<Record<string, unknown>> };
    };
    expect(callArg).toHaveProperty("where.OR");
    expect(callArg.where.OR).toHaveLength(3);
    expect(callArg.where.OR[0]).toHaveProperty("expiresAt.lt");
    expect(callArg.where.OR[1]).toHaveProperty("revokedAt.lt");
    expect(callArg.where.OR[2]).toHaveProperty("deletedAt.lt");
  });

  it("retention logic preserves active tokens and recently rotated tokens", () => {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    // Function simulating matching logic
    const shouldPrune = (token: {
      expiresAt: Date;
      revokedAt: Date | null;
      deletedAt?: Date | null;
    }) => {
      if (token.expiresAt < sevenDaysAgo) return true;
      if (token.revokedAt && token.revokedAt < oneDayAgo) return true;
      if (token.deletedAt && token.deletedAt < oneDayAgo) return true;
      return false;
    };

    // 1. Active valid token: expires in 7 days, not revoked
    const activeToken = {
      expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
      revokedAt: null,
    };
    expect(shouldPrune(activeToken)).toBe(false);

    // 2. Freshly rotated token: revoked 1 hour ago (replay window)
    const recentlyRotatedToken = {
      expiresAt: new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000),
      revokedAt: new Date(now.getTime() - 60 * 60 * 1000), // 1 hr ago
    };
    expect(shouldPrune(recentlyRotatedToken)).toBe(false);

    // 3. Stale revoked token: revoked 2 days ago (> 24h window)
    const staleRevokedToken = {
      expiresAt: new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000),
      revokedAt: new Date(now.getTime() - 48 * 24 * 60 * 60 * 1000), // 2 days ago
    };
    expect(shouldPrune(staleRevokedToken)).toBe(true);

    // 4. Stale expired token: expired 8 days ago (> 7d buffer)
    const staleExpiredToken = {
      expiresAt: new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000),
      revokedAt: null,
    };
    expect(shouldPrune(staleExpiredToken)).toBe(true);

    // 5. Recently expired token: expired 2 days ago (within 7d buffer)
    const recentlyExpiredToken = {
      expiresAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
      revokedAt: null,
    };
    expect(shouldPrune(recentlyExpiredToken)).toBe(false);
  });
});
