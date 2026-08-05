import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  calculateCardExpiration,
  autoResolveExpiredCards,
} from "../domain/card-expiration.service.js";
import { prisma } from "@pillar/database";

describe("Intelligence Card Expiration & Auto-Resolve Tests (Task 11)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("should calculate 7 days default expiration for critical and high severity cards", () => {
    const now = Date.now();
    const criticalExpiry = calculateCardExpiration("critical");
    const highExpiry = calculateCardExpiration("high");

    const criticalDays = Math.round(
      (criticalExpiry.getTime() - now) / (1000 * 60 * 60 * 24),
    );
    const highDays = Math.round(
      (highExpiry.getTime() - now) / (1000 * 60 * 60 * 24),
    );

    expect(criticalDays).toBe(7);
    expect(highDays).toBe(7);
  });

  it("should calculate 14 days default expiration for medium severity cards", () => {
    const now = Date.now();
    const mediumExpiry = calculateCardExpiration("medium");
    const mediumDays = Math.round(
      (mediumExpiry.getTime() - now) / (1000 * 60 * 60 * 24),
    );

    expect(mediumDays).toBe(14);
  });

  it("should calculate 30 days default expiration for low and info severity cards", () => {
    const now = Date.now();
    const lowExpiry = calculateCardExpiration("low");
    const lowDays = Math.round(
      (lowExpiry.getTime() - now) / (1000 * 60 * 60 * 24),
    );

    expect(lowDays).toBe(30);
  });

  it("should respect explicit expiresInDays override when provided", () => {
    const now = Date.now();
    const customExpiry = calculateCardExpiration("critical", 3);
    const customDays = Math.round(
      (customExpiry.getTime() - now) / (1000 * 60 * 60 * 24),
    );

    expect(customDays).toBe(3);
  });

  it("should update overdue pending_review cards to expired status", async () => {
    vi.spyOn(prisma.intelligenceCard, "updateMany").mockResolvedValue({
      count: 3,
    });

    const result = await autoResolveExpiredCards();

    expect(result.expiredCount).toBe(3);
    expect(prisma.intelligenceCard.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: "pending_review",
        }),
        data: {
          status: "expired",
        },
      }),
    );
  });
});
