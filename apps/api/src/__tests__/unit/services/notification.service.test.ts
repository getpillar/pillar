import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  getMissedNotifications,
} from "@/modules/notifications/services/notification.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    notification: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      updateMany: vi.fn(),
    },
    tenantMembership: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock("@/common/redis.js", () => ({
  redis: {
    set: vi.fn(),
    get: vi.fn(),
    del: vi.fn(),
    publish: vi.fn(),
  },
  createRedisConnection: vi.fn(() => ({
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
    on: vi.fn(),
    quit: vi.fn(),
  })),
}));

import { prisma } from "@pillar/database";

describe("Notification Service — Where Clause Typing & Tenant Scoping (Point 5.9)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const notificationId = "33333333-3333-3333-3333-333333333333";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getNotifications", () => {
    it("uses typed Prisma.NotificationWhereInput with tenantId, userId, and deletedAt: null", async () => {
      const mockNotifications = [
        {
          id: notificationId,
          tenantId,
          userId,
          title: "Task Assigned",
          message: "You were assigned to framing",
          isRead: false,
          priority: "urgent",
          createdAt: new Date("2026-11-01"),
        },
      ];

      vi.mocked(prisma.notification.findMany).mockResolvedValue(
        mockNotifications as never,
      );
      vi.mocked(prisma.notification.count).mockResolvedValue(1);

      const result = await getNotifications(tenantId, userId, {
        status: "unread",
        priority: "urgent",
        page: 2,
        limit: 10,
      });

      expect(prisma.notification.findMany).toHaveBeenCalledWith({
        where: {
          tenantId,
          userId,
          deletedAt: null,
          isRead: false,
          priority: "urgent",
        },
        orderBy: { createdAt: "desc" },
        skip: 10,
        take: 10,
      });

      expect(prisma.notification.count).toHaveBeenCalledWith({
        where: {
          tenantId,
          userId,
          deletedAt: null,
          isRead: false,
          priority: "urgent",
        },
      });

      expect(result.data).toEqual({
        items: mockNotifications,
        meta: {
          page: 2,
          limit: 10,
          total: 1,
          totalPages: 1,
        },
      });
    });

    it("applies isRead: true when status is read", async () => {
      vi.mocked(prisma.notification.findMany).mockResolvedValue([]);
      vi.mocked(prisma.notification.count).mockResolvedValue(0);

      await getNotifications(tenantId, userId, {
        status: "read",
        page: 1,
        limit: 25,
      });

      expect(prisma.notification.findMany).toHaveBeenCalledWith({
        where: {
          tenantId,
          userId,
          deletedAt: null,
          isRead: true,
        },
        orderBy: { createdAt: "desc" },
        skip: 0,
        take: 25,
      });
    });
  });

  describe("getUnreadCount", () => {
    it("counts unread notifications with tenant scope and soft-delete check", async () => {
      vi.mocked(prisma.notification.count).mockResolvedValue(5);

      const result = await getUnreadCount(tenantId, userId);

      expect(prisma.notification.count).toHaveBeenCalledWith({
        where: {
          tenantId,
          userId,
          isRead: false,
          deletedAt: null,
        },
      });
      expect(result).toEqual({ data: { count: 5 } });
    });
  });

  describe("markAsRead", () => {
    it("updates unread notification scoped to tenant and user", async () => {
      vi.mocked(prisma.notification.updateMany).mockResolvedValue({ count: 1 });

      const result = await markAsRead(notificationId, tenantId, userId);

      expect(prisma.notification.updateMany).toHaveBeenCalledWith({
        where: {
          id: notificationId,
          tenantId,
          userId,
          isRead: false,
          deletedAt: null,
        },
        data: {
          isRead: true,
          readAt: expect.any(Date),
        },
      });
      expect(result).toEqual({ data: true });
    });

    it("returns NOT_FOUND if notification does not exist or belongs to another tenant", async () => {
      vi.mocked(prisma.notification.updateMany).mockResolvedValue({ count: 0 });
      vi.mocked(prisma.notification.findFirst).mockResolvedValue(null);

      const result = await markAsRead(notificationId, tenantId, userId);

      expect(prisma.notification.findFirst).toHaveBeenCalledWith({
        where: {
          id: notificationId,
          tenantId,
          userId,
          deletedAt: null,
        },
        select: { id: true, isRead: true },
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("returns data: true if notification was already marked as read", async () => {
      vi.mocked(prisma.notification.updateMany).mockResolvedValue({ count: 0 });
      vi.mocked(prisma.notification.findFirst).mockResolvedValue({
        id: notificationId,
        isRead: true,
      } as never);

      const result = await markAsRead(notificationId, tenantId, userId);

      expect(result).toEqual({ data: true });
    });
  });

  describe("markAllAsRead", () => {
    it("updates all unread notifications with tenant and user scope", async () => {
      vi.mocked(prisma.notification.updateMany).mockResolvedValue({ count: 3 });

      const result = await markAllAsRead(tenantId, userId);

      expect(prisma.notification.updateMany).toHaveBeenCalledWith({
        where: {
          tenantId,
          userId,
          isRead: false,
          deletedAt: null,
        },
        data: {
          isRead: true,
          readAt: expect.any(Date),
        },
      });
      expect(result).toEqual({ data: true });
    });
  });

  describe("getMissedNotifications", () => {
    it("returns empty notifications and hasMore=false when lastEventId is not provided", async () => {
      const result = await getMissedNotifications(tenantId, userId);
      expect(result).toEqual({ notifications: [], hasMore: false });
      expect(prisma.notification.findFirst).not.toHaveBeenCalled();
    });

    it("returns empty notifications and hasMore=false when lastEventId is not found", async () => {
      vi.mocked(prisma.notification.findFirst).mockResolvedValue(null);

      const result = await getMissedNotifications(
        tenantId,
        userId,
        "non-existent-event",
      );

      expect(prisma.notification.findFirst).toHaveBeenCalledWith({
        where: {
          id: "non-existent-event",
          tenantId,
          userId,
          deletedAt: null,
        },
        select: { createdAt: true },
      });
      expect(result).toEqual({ notifications: [], hasMore: false });
    });

    it("queries missed notifications after last notification timestamp with soft-delete check and take: 51", async () => {
      const lastCreatedAt = new Date("2026-11-01T10:00:00Z");
      vi.mocked(prisma.notification.findFirst).mockResolvedValue({
        createdAt: lastCreatedAt,
      } as never);

      const missed = [
        {
          id: "notif-2",
          title: "New RFI",
          createdAt: new Date("2026-11-01T10:05:00Z"),
        },
      ];
      vi.mocked(prisma.notification.findMany).mockResolvedValue(
        missed as never,
      );

      const result = await getMissedNotifications(
        tenantId,
        userId,
        notificationId,
      );

      expect(prisma.notification.findMany).toHaveBeenCalledWith({
        where: {
          tenantId,
          userId,
          createdAt: { gt: lastCreatedAt },
          deletedAt: null,
        },
        orderBy: { createdAt: "asc" },
        take: 51,
      });
      expect(result).toEqual({ notifications: missed, hasMore: false });
    });

    it("returns hasMore=true and slices extra item when query returns limit + 1 items", async () => {
      const lastCreatedAt = new Date("2026-11-01T10:00:00Z");
      vi.mocked(prisma.notification.findFirst).mockResolvedValue({
        createdAt: lastCreatedAt,
      } as never);

      // Custom limit: 2, returns 3 items
      const items = [
        {
          id: "notif-1",
          title: "N1",
          createdAt: new Date("2026-11-01T10:01:00Z"),
        },
        {
          id: "notif-2",
          title: "N2",
          createdAt: new Date("2026-11-01T10:02:00Z"),
        },
        {
          id: "notif-3",
          title: "N3",
          createdAt: new Date("2026-11-01T10:03:00Z"),
        },
      ];
      vi.mocked(prisma.notification.findMany).mockResolvedValue(items as never);

      const result = await getMissedNotifications(
        tenantId,
        userId,
        notificationId,
        2,
      );

      expect(prisma.notification.findMany).toHaveBeenCalledWith({
        where: {
          tenantId,
          userId,
          createdAt: { gt: lastCreatedAt },
          deletedAt: null,
        },
        orderBy: { createdAt: "asc" },
        take: 3,
      });
      expect(result.hasMore).toBe(true);
      expect(result.notifications).toHaveLength(2);
      expect(result.notifications).toEqual(items.slice(0, 2));
    });
  });
});
