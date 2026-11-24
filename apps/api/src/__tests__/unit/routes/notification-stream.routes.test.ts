/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { notificationRoutes } from "@/modules/notifications/routes/notification.routes.js";
import * as NotificationService from "@/modules/notifications/services/notification.service.js";

vi.mock(
  "@/modules/notifications/services/notification.service.js",
  async (importOriginal) => {
    const actual = await importOriginal<typeof NotificationService>();
    return {
      ...actual,
      getMissedNotifications: vi
        .fn()
        .mockResolvedValue({ notifications: [], hasMore: false }),
      subscribeUserNotifications: vi.fn().mockResolvedValue(async () => {}),
      subscribeTenantNotifications: vi.fn().mockResolvedValue(async () => {}),
      consumeStreamTicket: vi.fn().mockResolvedValue(null),
    };
  },
);

describe("Notification Routes — SSE Stream Connection Management", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";

  let app: any;
  let lastReply: any;

  beforeEach(async () => {
    vi.clearAllMocks();
    NotificationService.sseConnectionManager.reset();
    lastReply = undefined;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);
    app.decorateRequest("ticketAuth", undefined);

    app.addHook("onRequest", async (req: any, reply: any) => {
      lastReply = reply;
      req.tenantId = mockTenantId;
      req.userId = mockUserId;
      req.userRole = Role.Admin;
      req.userPermissions = [];
    });

    await app.register(notificationRoutes, { prefix: "/notifications" });
    await app.ready();
  });

  describe("GET /notifications/stream", () => {
    it("should reject with 429 when user connection limit is exceeded", async () => {
      // Simulate exhausting user connections
      vi.spyOn(
        NotificationService.sseConnectionManager,
        "canConnect",
      ).mockReturnValueOnce({
        allowed: false,
        reason: "USER_LIMIT_EXCEEDED",
      });

      const res = await app.inject({
        method: "GET",
        url: "/notifications/stream",
      });

      expect(res.statusCode).toBe(429);
      const json = res.json();
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("SSE_CONNECTION_LIMIT_EXCEEDED");
      expect(json.error.message).toContain(
        "Maximum concurrent notification streams exceeded",
      );
    });

    it("should reject with 429 when global server connection limit is reached", async () => {
      vi.spyOn(
        NotificationService.sseConnectionManager,
        "canConnect",
      ).mockReturnValueOnce({
        allowed: false,
        reason: "GLOBAL_LIMIT_EXCEEDED",
      });

      const res = await app.inject({
        method: "GET",
        url: "/notifications/stream",
      });

      expect(res.statusCode).toBe(429);
      const json = res.json();
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("SSE_CONNECTION_LIMIT_EXCEEDED");
      expect(json.error.message).toContain(
        "Server notification stream capacity reached",
      );
    });

    it("should establish SSE stream, subscribe to multiplexer, and return text/event-stream headers", async () => {
      vi.mocked(
        NotificationService.subscribeUserNotifications,
      ).mockImplementationOnce(async () => {
        setTimeout(() => {
          if (lastReply && !lastReply.raw.writableEnded) {
            lastReply.raw.end();
          }
        }, 20);
        return async () => {};
      });

      const res = await app.inject({
        method: "GET",
        url: "/notifications/stream",
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toBe("text/event-stream");
      expect(res.headers["cache-control"]).toBe("no-cache, no-transform");
      expect(res.headers["connection"]).toBe("keep-alive");
      expect(res.body).toContain(
        'event: connected\ndata: {"type":"CONNECTED"}',
      );

      expect(
        NotificationService.subscribeUserNotifications,
      ).toHaveBeenCalledWith(mockUserId, expect.any(Function));
      expect(
        NotificationService.subscribeTenantNotifications,
      ).toHaveBeenCalledWith(mockTenantId, expect.any(Function));
    });

    it("should stream missed notifications if lastEventId is provided", async () => {
      const missed = [
        { id: "evt-missed-1", title: "Missed 1", createdAt: new Date() },
      ];
      vi.mocked(
        NotificationService.getMissedNotifications,
      ).mockResolvedValueOnce({ notifications: missed as any, hasMore: false });

      vi.mocked(
        NotificationService.subscribeUserNotifications,
      ).mockImplementationOnce(async () => {
        setTimeout(() => {
          if (lastReply && !lastReply.raw.writableEnded) {
            lastReply.raw.end();
          }
        }, 20);
        return async () => {};
      });

      const res = await app.inject({
        method: "GET",
        url: "/notifications/stream?lastEventId=evt-0",
      });

      expect(res.statusCode).toBe(200);
      expect(res.body).toContain("id: evt-missed-1");
      expect(res.body).toContain("NEW_NOTIFICATION");
    });

    it("should emit missed_truncated event when hasMore is true", async () => {
      const missed = [
        { id: "evt-missed-1", title: "Missed 1", createdAt: new Date() },
      ];
      vi.mocked(
        NotificationService.getMissedNotifications,
      ).mockResolvedValueOnce({ notifications: missed as any, hasMore: true });

      vi.mocked(
        NotificationService.subscribeUserNotifications,
      ).mockImplementationOnce(async () => {
        setTimeout(() => {
          if (lastReply && !lastReply.raw.writableEnded) {
            lastReply.raw.end();
          }
        }, 20);
        return async () => {};
      });

      const res = await app.inject({
        method: "GET",
        url: "/notifications/stream?lastEventId=evt-0",
      });

      expect(res.statusCode).toBe(200);
      expect(res.body).toContain("id: evt-missed-1");
      expect(res.body).toContain("event: missed_truncated");
      expect(res.body).toContain("MISSED_NOTIFICATIONS_TRUNCATED");
    });
  });
});
