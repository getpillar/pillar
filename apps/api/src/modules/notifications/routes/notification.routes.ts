import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "../../../common/schemas/common.schema.js";
import * as NotificationService from "../services/notification.service.js";

const listQuerySchema = z.object({
  status: z.enum(["all", "unread", "read"]).optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const preferenceSchema = z.object({
  inAppEnabled: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  digestFrequency: z.enum(["immediate", "daily", "weekly", "none"]).optional(),
  notifyTaskAssigned: z.boolean().optional(),
  notifyRfiAssigned: z.boolean().optional(),
  notifyRfiResponse: z.boolean().optional(),
  notifyProjectUpdates: z.boolean().optional(),
});

export const notificationRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const query = listQuerySchema.parse(request.query);
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;

    const result = await NotificationService.getNotifications(
      tenantId,
      userId,
      { status: query.status, priority: query.priority, page, limit },
    );

    return reply.send({
      success: true,
      data: result.data,
    });
  });

  fastify.get("/unread-count", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await NotificationService.getUnreadCount(tenantId, userId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/stream/ticket", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const authHeader = request.headers.authorization;
    if (!authHeader) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Missing authorization header" },
      });
    }

    const { randomBytes } = await import("node:crypto");
    const ticket = randomBytes(32).toString("hex");

    const { redis } = await import("../../../common/redis.js");
    await redis.set(`ticket:${ticket}`, authHeader, "EX", 30);

    return reply.send({ success: true, data: { ticket } });
  });

  fastify.get(
    "/stream",
    {
      onRequest: async (request) => {
        const ticket = (request.query as { ticket?: string }).ticket;
        if (ticket && !request.headers.authorization) {
          const { redis } = await import("../../../common/redis.js");
          const authHeader = await redis.get(`ticket:${ticket}`);
          if (authHeader) {
            request.headers.authorization = authHeader;
            await redis.del(`ticket:${ticket}`);
          }
        }
      },
    },
    async (request, reply) => {
      const tenantId = request.tenantId;
      const userId = request.userId;

      if (!tenantId || !userId) {
        return reply.status(400).send({
          success: false,
          error: { code: "NO_TENANT", message: "Tenant context required" },
        });
      }

      reply.raw.setHeader("Content-Type", "text/event-stream");
      reply.raw.setHeader("Cache-Control", "no-cache");
      reply.raw.setHeader("Connection", "keep-alive");
      reply.raw.setHeader("Access-Control-Allow-Origin", process.env.CORS_ORIGIN || "http://localhost:3000");
      reply.raw.flushHeaders();

      // Send initial connection successful message
      reply.raw.write('data: {"type":"CONNECTED"}\n\n');

      // Setup Redis Subscriber
      const { createRedisConnection } = await import(
        "../../../common/redis.js"
      );
      const subscriber = createRedisConnection();
      const channel = `user:notifications:${userId}`;

      await subscriber.subscribe(channel);

      subscriber.on("message", (ch, message) => {
        if (ch === channel) {
          reply.raw.write(`data: ${message}\n\n`);
        }
      });

      // Keep connection alive
      const keepAlive = setInterval(() => {
        reply.raw.write(':\n\n'); // SSE comment to keep connection open
      }, 30000);

      request.raw.on("close", () => {
        clearInterval(keepAlive);
        subscriber.unsubscribe(channel);
        subscriber.quit();
      });
    },
  );

  fastify.post("/:id/read", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await NotificationService.markAsRead(id, tenantId, userId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Notification not found" },
      });
    }

    return reply.send({ success: true });
  });

  fastify.post("/read-all", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    await NotificationService.markAllAsRead(tenantId, userId);

    return reply.send({ success: true });
  });

  fastify.get("/preferences", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await NotificationService.getPreferences(tenantId, userId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.put("/preferences", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const updates = preferenceSchema.parse(request.body);

    const result = await NotificationService.updatePreferences(
      tenantId,
      userId,
      updates,
    );

    return reply.send({ success: true, data: result.data });
  });
};
