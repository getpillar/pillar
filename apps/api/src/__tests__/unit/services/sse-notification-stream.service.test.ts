/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as NotificationService from "@/modules/notifications/services/notification.service";
import { prisma } from "@pillar/database";
import { redis } from "@/common/redis";

vi.mock("@pillar/database", () => ({
  prisma: {
    notification: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/common/redis", () => ({
  redis: {
    set: vi.fn().mockResolvedValue("OK"),
    get: vi.fn(),
    del: vi.fn().mockResolvedValue(1),
  },
  createRedisConnection: vi.fn().mockReturnValue({
    subscribe: vi.fn().mockResolvedValue(1),
    on: vi.fn(),
    unsubscribe: vi.fn(),
    quit: vi.fn(),
  }),
}));

describe("SSE Notification Stream & Catchup Service", () => {
  const tenantId = "tenant-1";
  const userId = "user-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getMissedNotifications", () => {
    it("should return empty array when lastEventId is omitted", async () => {
      const res = await NotificationService.getMissedNotifications(
        tenantId,
        userId,
      );
      expect(res).toEqual([]);
      expect(prisma.notification.findFirst).not.toHaveBeenCalled();
    });

    it("should return empty array if lastEventId is not found", async () => {
      vi.mocked(prisma.notification.findFirst).mockResolvedValue(null);

      const res = await NotificationService.getMissedNotifications(
        tenantId,
        userId,
        "nonexistent-id",
      );
      expect(res).toEqual([]);
    });

    it("should return missed notifications created after lastEventId timestamp", async () => {
      const refDate = new Date("2026-08-10T08:00:00Z");
      vi.mocked(prisma.notification.findFirst).mockResolvedValue({
        createdAt: refDate,
      } as any);

      const missedItems = [
        {
          id: "n-2",
          title: "Document Approved",
          createdAt: new Date("2026-08-10T08:05:00Z"),
        },
        {
          id: "n-3",
          title: "Change Order Submitted",
          createdAt: new Date("2026-08-10T08:10:00Z"),
        },
      ];
      vi.mocked(prisma.notification.findMany).mockResolvedValue(
        missedItems as any,
      );

      const res = await NotificationService.getMissedNotifications(
        tenantId,
        userId,
        "n-1",
      );

      expect(prisma.notification.findMany).toHaveBeenCalledWith({
        where: {
          tenantId,
          userId,
          createdAt: { gt: refDate },
        },
        orderBy: { createdAt: "asc" },
        take: 50,
      });
      expect(res).toEqual(missedItems);
    });
  });

  describe("Single-use Stream Ticket Lifecycle", () => {
    it("should generate a 32-byte hex stream ticket in Redis with 30s TTL", async () => {
      const authHeader = "Bearer mock-token";
      const { ticket } =
        await NotificationService.generateStreamTicket(authHeader);

      expect(ticket).toBeDefined();
      expect(ticket.length).toBe(64);
      expect(redis.set).toHaveBeenCalledWith(
        `ticket:${ticket}`,
        authHeader,
        "EX",
        30,
      );
    });

    it("should consume and delete stream ticket atomically", async () => {
      const authHeader = "Bearer mock-token";
      vi.mocked(redis.get).mockResolvedValue(authHeader);

      const consumed =
        await NotificationService.consumeStreamTicket("mock-ticket");

      expect(consumed).toBe(authHeader);
      expect(redis.del).toHaveBeenCalledWith("ticket:mock-ticket");
    });
  });
});
