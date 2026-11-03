import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
import { serverConfig } from "@pillar/config";
import {
  idParamSchema,
  successResponseSchema,
} from "@/common/schemas/common.schema.js";
import {
  userIdParamSchema,
  streamQuerySchema,
  listQuerySchema,
  replacePreferenceSchema,
  patchPreferenceSchema,
} from "@/modules/notifications/schemas/notification.schema.js";
import * as NotificationService from "@/modules/notifications/services/notification.service.js";
import { Permission, Role } from "@pillar/shared";
import { prisma } from "@pillar/database";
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
  sendForbidden,
} from "@/common/utils/response.util.js";

const notificationTags = ["Notifications"];
const preferenceTags = ["Notifications", "Preferences"];

export const notificationRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: notificationTags,
        summary:
          "List notifications for current user with filters and pagination",
        querystring: listQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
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
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: notificationTags,
        summary: "Get unread notification count for current user",
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await NotificationService.getUnreadCount(tenantId, userId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/stream/ticket",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: notificationTags,
        summary: "Generate short-lived SSE stream ticket",
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const authHeader = request.headers.authorization;
      if (!authHeader) {
        return sendUnauthorized(
          reply,
          "UNAUTHORIZED",
          "Missing authorization header",
        );
      }

      const { ticket } =
        await NotificationService.generateStreamTicket(authHeader);

      return sendSuccess(reply, { ticket });
    },
  );

  fastify.get(
    "/stream",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: notificationTags,
        summary: "Server-Sent Events real-time notification stream",
        querystring: streamQuerySchema,
      },
      onRequest: async (request) => {
        const query = streamQuerySchema.parse(request.query);
        if (query.ticket && !request.headers.authorization) {
          const authHeader = await NotificationService.consumeStreamTicket(
            query.ticket,
          );
          if (authHeader) {
            request.headers.authorization = authHeader;
          }
        }
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const headerLastEventId = request.headers["last-event-id"] as
        | string
        | undefined;
      const query = streamQuerySchema.parse(request.query);
      const lastEventId = headerLastEventId || query.lastEventId;

      reply.raw.setHeader("Content-Type", "text/event-stream");
      reply.raw.setHeader("Cache-Control", "no-cache, no-transform");
      reply.raw.setHeader("Connection", "keep-alive");
      reply.raw.setHeader("X-Accel-Buffering", "no");
      reply.raw.setHeader(
        "Access-Control-Allow-Origin",
        serverConfig.corsOrigin[0] ?? "*",
      );
      reply.raw.flushHeaders();

      // Send initial connection successful message
      reply.raw.write('event: connected\ndata: {"type":"CONNECTED"}\n\n');

      // Check and stream missed notifications if client reconnected with lastEventId
      if (lastEventId) {
        const missedNotifications =
          await NotificationService.getMissedNotifications(
            tenantId,
            userId,
            lastEventId,
          );

        for (const item of missedNotifications) {
          const payload = JSON.stringify({
            type: "NEW_NOTIFICATION",
            notification: item,
          });
          reply.raw.write(
            `id: ${item.id}\nevent: notification\ndata: ${payload}\n\n`,
          );
        }
      }

      // Setup Redis Subscriber
      const subscriber = NotificationService.createNotificationSubscriber();
      const channel = `user:notifications:${userId}`;

      await subscriber.subscribe(channel);

      subscriber.on("message", (ch, message) => {
        if (ch === channel) {
          try {
            const parsed = JSON.parse(message);
            const eventId =
              parsed.id || parsed.notificationId || `evt-${Date.now()}`;
            reply.raw.write(
              `id: ${eventId}\nevent: notification\ndata: ${message}\n\n`,
            );
          } catch {
            reply.raw.write(`event: notification\ndata: ${message}\n\n`);
          }
        }
      });

      // Keep connection alive with 15-second structured PING frames
      const keepAlive = setInterval(() => {
        reply.raw.write(
          `event: ping\ndata: ${JSON.stringify({ type: "PING", timestamp: new Date().toISOString() })}\n\n`,
        );
      }, 15000);

      request.raw.on("close", () => {
        clearInterval(keepAlive);
        subscriber.unsubscribe(channel);
        subscriber.quit();
      });
    },
  );

  fastify.post(
    "/:id/read",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: notificationTags,
        summary: "Mark a notification as read",
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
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
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: notificationTags,
        summary: "Mark all notifications as read for current user",
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      await NotificationService.markAllAsRead(tenantId, userId);

      return sendSuccess(reply, null);
    },
  );

  // Current user preference routes
  fastify.get(
    "/preferences",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: preferenceTags,
        summary: "Get current user notification preferences",
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await NotificationService.getPreferences(tenantId, userId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.put(
    "/preferences",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: preferenceTags,
        summary: "Replace current user notification preferences",
        body: replacePreferenceSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const preferences = replacePreferenceSchema.parse(request.body);

      const result = await NotificationService.replacePreferences(
        tenantId,
        userId,
        preferences,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.patch(
    "/preferences",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: preferenceTags,
        summary: "Partially update current user notification preferences",
        body: patchPreferenceSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const updates = patchPreferenceSchema.parse(request.body);

      const result = await NotificationService.updatePreferences(
        tenantId,
        userId,
        updates,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/preferences",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: preferenceTags,
        summary: "Reset current user notification preferences to default",
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await NotificationService.resetPreferences(
        tenantId,
        userId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  // User-scoped preference routes (self or Permission.MANAGE_USERS)
  const userIdParam = userIdParamSchema;

  const checkUserAccess = async (
    request: FastifyRequest,
    reply: FastifyReply,
    targetUserId: string,
    tenantId: string,
  ) => {
    const currentUserId = requireUserId(request);
    const hasPermission =
      currentUserId === targetUserId ||
      request.userPermissions?.includes(Permission.MANAGE_USERS) ||
      request.userRole === Role.Admin ||
      request.userRole === Role.Owner;

    if (!hasPermission) {
      sendForbidden(
        reply,
        "FORBIDDEN",
        "You do not have permission to manage this user's notification preferences",
      );
      return false;
    }

    const membership = await prisma.tenantMembership.findFirst({
      where: { tenantId, userId: targetUserId },
    });

    if (!membership) {
      sendNotFound(reply, "User");
      return false;
    }

    return true;
  };

  fastify.get(
    "/preferences/:userId",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: preferenceTags,
        summary: "Get notification preferences for a user",
        params: userIdParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { userId: targetUserId } = userIdParam.parse(request.params);

      const allowed = await checkUserAccess(
        request,
        reply,
        targetUserId,
        tenantId,
      );
      if (!allowed) return;

      const result = await NotificationService.getPreferences(
        tenantId,
        targetUserId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.put(
    "/preferences/:userId",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: preferenceTags,
        summary: "Replace notification preferences for a user",
        params: userIdParamSchema,
        body: replacePreferenceSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { userId: targetUserId } = userIdParam.parse(request.params);

      const allowed = await checkUserAccess(
        request,
        reply,
        targetUserId,
        tenantId,
      );
      if (!allowed) return;

      const preferences = replacePreferenceSchema.parse(request.body);

      const result = await NotificationService.replacePreferences(
        tenantId,
        targetUserId,
        preferences,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.patch(
    "/preferences/:userId",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: preferenceTags,
        summary: "Partially update notification preferences for a user",
        params: userIdParamSchema,
        body: patchPreferenceSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { userId: targetUserId } = userIdParam.parse(request.params);

      const allowed = await checkUserAccess(
        request,
        reply,
        targetUserId,
        tenantId,
      );
      if (!allowed) return;

      const updates = patchPreferenceSchema.parse(request.body);

      const result = await NotificationService.updatePreferences(
        tenantId,
        targetUserId,
        updates,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.delete(
    "/preferences/:userId",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: preferenceTags,
        summary: "Reset notification preferences for a user to default",
        params: userIdParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { userId: targetUserId } = userIdParam.parse(request.params);

      const allowed = await checkUserAccess(
        request,
        reply,
        targetUserId,
        tenantId,
      );
      if (!allowed) return;

      const result = await NotificationService.resetPreferences(
        tenantId,
        targetUserId,
      );

      return sendSuccess(reply, result.data);
    },
  );
};
