/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as NotificationService from "@/modules/notifications/services/notification.service";
import { prisma } from "@pillar/database";
import { redis, createRedisConnection } from "@/common/redis";

const { mockSubscriber, subscriberEventHandlers } = vi.hoisted(() => {
  const handlers = new Map<string, ((...args: any[]) => void)[]>();
  const sub = {
    subscribe: vi.fn().mockResolvedValue(1),
    on: vi.fn((event: string, handler: (...args: any[]) => void) => {
      const list = handlers.get(event) || [];
      list.push(handler);
      handlers.set(event, list);
      return sub;
    }),
    unsubscribe: vi.fn().mockResolvedValue(1),
    quit: vi.fn().mockResolvedValue("OK"),
    status: "ready",
  };
  return { mockSubscriber: sub, subscriberEventHandlers: handlers };
});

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
    status: "close",
    set: vi.fn().mockResolvedValue("OK"),
    get: vi.fn(),
    del: vi.fn().mockResolvedValue(1),
    zremrangebyscore: vi.fn().mockResolvedValue(0),
    zcard: vi.fn().mockResolvedValue(0),
    zadd: vi.fn().mockResolvedValue(1),
    pexpire: vi.fn().mockResolvedValue(1),
    zrem: vi.fn().mockResolvedValue(1),
  },
  createRedisConnection: vi.fn(() => mockSubscriber),
}));

describe("SSE Notification Stream & Catchup Service", () => {
  const tenantId = "tenant-1";
  const userId = "user-1";

  beforeEach(() => {
    vi.clearAllMocks();
    (redis as any).status = "close";
    subscriberEventHandlers.clear();
    NotificationService.notificationSubscriberHub.resetForTesting();
    NotificationService.sseConnectionManager.reset();
  });

  describe("getMissedNotifications", () => {
    it("should return empty notifications and hasMore=false when lastEventId is omitted", async () => {
      const res = await NotificationService.getMissedNotifications(
        tenantId,
        userId,
      );
      expect(res).toEqual({ notifications: [], hasMore: false });
      expect(prisma.notification.findFirst).not.toHaveBeenCalled();
    });

    it("should return empty notifications and hasMore=false if lastEventId is not found", async () => {
      vi.mocked(prisma.notification.findFirst).mockResolvedValue(null);

      const res = await NotificationService.getMissedNotifications(
        tenantId,
        userId,
        "nonexistent-id",
      );
      expect(res).toEqual({ notifications: [], hasMore: false });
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
          deletedAt: null,
        },
        orderBy: { createdAt: "asc" },
        take: 51,
      });
      expect(res).toEqual({ notifications: missedItems, hasMore: false });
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

  describe("NotificationSubscriberHub (Shared Redis Subscriber Multiplexing)", () => {
    it("should multiplex multiple subscribers over a single Redis client", async () => {
      const listener1 = vi.fn();
      const listener2 = vi.fn();

      const unsub1 = await NotificationService.subscribeUserNotifications(
        "user-A",
        listener1,
      );
      const unsub2 = await NotificationService.subscribeUserNotifications(
        "user-A",
        listener2,
      );

      // Only one Redis connection created across both subscriptions
      expect(createRedisConnection).toHaveBeenCalledTimes(1);

      // Redis subscribe called only once for the channel
      expect(mockSubscriber.subscribe).toHaveBeenCalledTimes(1);
      expect(mockSubscriber.subscribe).toHaveBeenCalledWith(
        "user:notifications:user-A",
      );

      // Verify active listener count
      expect(
        NotificationService.notificationSubscriberHub.getActiveListenerCount(
          "user-A",
        ),
      ).toBe(2);

      // Simulate incoming Redis pub/sub message
      const messageHandlers = subscriberEventHandlers.get("message") || [];
      expect(messageHandlers.length).toBeGreaterThan(0);

      const payload = JSON.stringify({ id: "evt-1", title: "Test Event" });
      for (const handler of messageHandlers) {
        handler("user:notifications:user-A", payload);
      }

      // Both listeners receive the dispatched message
      expect(listener1).toHaveBeenCalledWith(payload);
      expect(listener2).toHaveBeenCalledWith(payload);

      // Unsubscribing one listener leaves the channel active
      await unsub1();
      expect(mockSubscriber.unsubscribe).not.toHaveBeenCalled();
      expect(
        NotificationService.notificationSubscriberHub.getActiveListenerCount(
          "user-A",
        ),
      ).toBe(1);

      // Unsubscribing the final listener unsubscribes the channel in Redis
      await unsub2();
      expect(mockSubscriber.unsubscribe).toHaveBeenCalledWith(
        "user:notifications:user-A",
      );
      expect(
        NotificationService.notificationSubscriberHub.getActiveListenerCount(
          "user-A",
        ),
      ).toBe(0);
    });

    it("should isolate messages across different user channels", async () => {
      const listenerUser1 = vi.fn();
      const listenerUser2 = vi.fn();

      await NotificationService.subscribeUserNotifications(
        "user-1",
        listenerUser1,
      );
      await NotificationService.subscribeUserNotifications(
        "user-2",
        listenerUser2,
      );

      expect(mockSubscriber.subscribe).toHaveBeenCalledWith(
        "user:notifications:user-1",
      );
      expect(mockSubscriber.subscribe).toHaveBeenCalledWith(
        "user:notifications:user-2",
      );

      const messageHandlers = subscriberEventHandlers.get("message") || [];
      const msgForUser1 = JSON.stringify({ id: "msg-1" });

      for (const handler of messageHandlers) {
        handler("user:notifications:user-1", msgForUser1);
      }

      expect(listenerUser1).toHaveBeenCalledWith(msgForUser1);
      expect(listenerUser2).not.toHaveBeenCalled();
    });

    it("should multiplex tenant notifications alongside user notifications", async () => {
      const listenerTenant = vi.fn();

      const unsubscribe =
        await NotificationService.subscribeTenantNotifications(
          "tenant-99",
          listenerTenant,
        );

      expect(mockSubscriber.subscribe).toHaveBeenCalledWith(
        "tenant:notifications:tenant-99",
      );

      const messageHandlers = subscriberEventHandlers.get("message") || [];
      const msgForTenant = JSON.stringify({
        type: "BULK_IMPORT_COMPLETED",
        projectId: "p1",
      });

      for (const handler of messageHandlers) {
        handler("tenant:notifications:tenant-99", msgForTenant);
      }

      expect(listenerTenant).toHaveBeenCalledWith(msgForTenant);

      await unsubscribe();
      expect(mockSubscriber.unsubscribe).toHaveBeenCalledWith(
        "tenant:notifications:tenant-99",
      );
    });

    it("should resubscribe to active channels when Redis connection recovers", async () => {
      const listener = vi.fn();
      await NotificationService.subscribeUserNotifications(
        "user-reconnect",
        listener,
      );

      expect(mockSubscriber.subscribe).toHaveBeenCalledTimes(1);

      // Trigger "ready" reconnect event
      const readyHandlers = subscriberEventHandlers.get("ready") || [];
      expect(readyHandlers.length).toBeGreaterThan(0);

      for (const handler of readyHandlers) {
        await handler();
      }

      expect(mockSubscriber.subscribe).toHaveBeenCalledTimes(2);
      expect(mockSubscriber.subscribe).toHaveBeenLastCalledWith(
        "user:notifications:user-reconnect",
      );
    });

    it("should safely close subscriber and clear channels on shutdown", async () => {
      const listener = vi.fn();
      await NotificationService.subscribeUserNotifications(
        "user-close",
        listener,
      );

      await NotificationService.notificationSubscriberHub.close();

      expect(mockSubscriber.quit).toHaveBeenCalled();
      expect(
        NotificationService.notificationSubscriberHub.getActiveChannelCount(),
      ).toBe(0);
    });
  });

  describe("SSEConnectionManager (Concurrent Connection Limits)", () => {
    it("should allow connections under the user and global limit", () => {
      const mgr = new NotificationService.SSEConnectionManager(3, 100);

      const adm1 = mgr.canConnect("u1");
      expect(adm1.allowed).toBe(true);
      const rel1 = mgr.trackConnection("u1");

      const adm2 = mgr.canConnect("u1");
      expect(adm2.allowed).toBe(true);
      const rel2 = mgr.trackConnection("u1");

      expect(mgr.getUserConnectionCount("u1")).toBe(2);
      expect(mgr.getTotalConnections()).toBe(2);

      rel1();
      expect(mgr.getUserConnectionCount("u1")).toBe(1);
      expect(mgr.getTotalConnections()).toBe(1);

      rel2();
      expect(mgr.getUserConnectionCount("u1")).toBe(0);
      expect(mgr.getTotalConnections()).toBe(0);
    });

    it("should reject connection when user limit is exceeded", () => {
      const mgr = new NotificationService.SSEConnectionManager(2, 100);

      const rel1 = mgr.trackConnection("u-capped");
      const rel2 = mgr.trackConnection("u-capped");

      const adm = mgr.canConnect("u-capped");
      expect(adm.allowed).toBe(false);
      expect(adm.reason).toBe("USER_LIMIT_EXCEEDED");

      // Another user is still allowed
      expect(mgr.canConnect("u-other").allowed).toBe(true);

      rel1();
      // Now allowed again
      expect(mgr.canConnect("u-capped").allowed).toBe(true);
      rel2();
    });

    it("should reject connection when global server capacity is reached", () => {
      const mgr = new NotificationService.SSEConnectionManager(10, 2);

      mgr.trackConnection("u1");
      mgr.trackConnection("u2");

      const adm = mgr.canConnect("u3");
      expect(adm.allowed).toBe(false);
      expect(adm.reason).toBe("GLOBAL_LIMIT_EXCEEDED");
    });

    it("should make connection release idempotent", () => {
      const mgr = new NotificationService.SSEConnectionManager(5, 50);

      const release = mgr.trackConnection("u-idem");
      expect(mgr.getUserConnectionCount("u-idem")).toBe(1);
      expect(mgr.getTotalConnections()).toBe(1);

      release();
      release();
      release();

      expect(mgr.getUserConnectionCount("u-idem")).toBe(0);
      expect(mgr.getTotalConnections()).toBe(0);
    });

    it("enforces cluster-wide per-user limits via Redis ZSET when Redis is ready", async () => {
      const mgr = new NotificationService.SSEConnectionManager(2, 50);
      (redis as any).status = "ready";

      // Simulate 2 connections already active across other API replicas
      vi.mocked((redis as any).zcard).mockResolvedValueOnce(2);
      const blocked = await mgr.acquireDistributedConnection("u-cluster");
      expect(blocked).toEqual({
        allowed: false,
        reason: "USER_LIMIT_EXCEEDED",
      });

      // Simulate 1 active connection -> permits new connection and releases on close
      vi.mocked((redis as any).zcard).mockResolvedValueOnce(1);
      const admitted = await mgr.acquireDistributedConnection("u-cluster");
      expect(admitted.allowed).toBe(true);
      expect((redis as any).zadd).toHaveBeenCalledWith(
        "sse:user:connections:u-cluster",
        expect.any(Number),
        expect.any(String),
      );
      expect((redis as any).pexpire).toHaveBeenCalled();

      await admitted.release?.();
      expect((redis as any).zrem).toHaveBeenCalledWith(
        "sse:user:connections:u-cluster",
        expect.any(String),
      );
    });
  });
});
