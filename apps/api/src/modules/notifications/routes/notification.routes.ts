import type { FastifyPluginAsync } from "fastify";
import { serverConfig } from "@pillar/config";
import { z } from "zod";
import { idParamSchema } from "@/common/schemas/common.schema.js";
import * as NotificationService from "@/modules/notifications/services/notification.service.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendNotFound,
  sendUnauthorized,
} from "@/common/utils/response.util.js";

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
  fastify.get(
    "/",
    { preHandler: [requireTenant, requireUser] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const query = listQuerySchema.parse(request.query);
      const page = query.page ?? 1;
      const limit = query.limit ?? 25;

      const result = await NotificationService.getNotifications(
        tenantId,
        userId,
        { status: query.status, priority: query.priority, page, limit },
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/unread-count",
    { preHandler: [requireTenant, requireUser] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await NotificationService.getUnreadCount(tenantId, userId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/stream/ticket",
    { preHandler: [requireTenant, requireUser] },
    async (request, reply) => {
      const authHeader = request.headers.authorization;
      if (!authHeader) {
        return sendUnauthorized(
          reply,
          "UNAUTHORIZED",
          "Missing authorization header",
        );
      }

      const { randomBytes } = await import("node:crypto");
      const ticket = randomBytes(32).toString("hex");

      const { redis } = await import("@/common/redis.js");
      await redis.set(`ticket:${ticket}`, authHeader, "EX", 30);

      return sendSuccess(reply, { ticket });
    },
  );

  fastify.get(
    "/stream",
    {
      preHandler: [requireTenant, requireUser],
      onRequest: async (request) => {
        const ticket = (request.query as { ticket?: string }).ticket;
        if (ticket && !request.headers.authorization) {
          const { redis } = await import("@/common/redis.js");
          const authHeader = await redis.get(`ticket:${ticket}`);
          if (authHeader) {
            request.headers.authorization = authHeader;
            await redis.del(`ticket:${ticket}`);
          }
        }
      },
    },
    async (request, reply) => {
      const userId = requireUserId(request);

      reply.raw.setHeader("Content-Type", "text/event-stream");
      reply.raw.setHeader("Cache-Control", "no-cache");
      reply.raw.setHeader("Connection", "keep-alive");
      reply.raw.setHeader(
        "Access-Control-Allow-Origin",
        serverConfig.corsOrigin[0] ?? "*",
      );
      reply.raw.flushHeaders();

      // Send initial connection successful message
      reply.raw.write('data: {"type":"CONNECTED"}\n\n');

      // Setup Redis Subscriber
      const { createRedisConnection } = await import("@/common/redis.js");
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
        reply.raw.write(":\n\n"); // SSE comment to keep connection open
      }, 30000);

      request.raw.on("close", () => {
        clearInterval(keepAlive);
        subscriber.unsubscribe(channel);
        subscriber.quit();
      });
    },
  );

  fastify.post(
    "/:id/read",
    { preHandler: [requireTenant, requireUser] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await NotificationService.markAsRead(id, tenantId, userId);

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Notification");
      }

      return sendSuccess(reply, null);
    },
  );

  fastify.post(
    "/read-all",
    { preHandler: [requireTenant, requireUser] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      await NotificationService.markAllAsRead(tenantId, userId);

      return sendSuccess(reply, null);
    },
  );

  fastify.get(
    "/preferences",
    { preHandler: [requireTenant, requireUser] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await NotificationService.getPreferences(tenantId, userId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.put(
    "/preferences",
    { preHandler: [requireTenant, requireUser] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const updates = preferenceSchema.parse(request.body);

      const result = await NotificationService.updatePreferences(
        tenantId,
        userId,
        updates,
      );

      return sendSuccess(reply, result.data);
    },
  );
};
