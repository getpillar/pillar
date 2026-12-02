import type { FastifyPluginAsync, FastifyRequest } from "fastify";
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
  sendTooManyRequests,
} from "@/common/utils/response.util.js";
import { ForbiddenError, NotFoundError } from "@/common/errors.js";

const notificationTags = ["Notifications"];
const preferenceTags = ["Notifications", "Preferences"];

/**
 * Access control check for user-scoped notification preferences.
 * Throws ForbiddenError if caller lacks permission (self or Permission.MANAGE_USERS / admin / owner).
 * Throws NotFoundError if target user is not a member of the current tenant.
 */
export const checkUserAccess = async (
  request: FastifyRequest,
  targetUserId: string,
  tenantId: string,
): Promise<void> => {
  const currentUserId = requireUserId(request);
  const hasPermission =
    currentUserId === targetUserId ||
    request.userPermissions?.includes(Permission.MANAGE_USERS) ||
    request.userRole === Role.Admin ||
    request.userRole === Role.Owner;

  if (!hasPermission) {
    throw new ForbiddenError(
      "You do not have permission to manage this user's notification preferences",
    );
  }

  const hasMembership = await NotificationService.verifyUserMembership(
    tenantId,
    targetUserId,
  );

  if (!hasMembership) {
    throw new NotFoundError("User");
  }
};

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
      config: {
        rateLimit: {
          max: 60,
          timeWindow: "1 minute",
        },
      },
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
            request.ticketAuth = authHeader;
          }
        }
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      // Enforce connection limits per user (distributed across cluster via Redis) and globally per instance
      const admission =
        await NotificationService.sseConnectionManager.acquireDistributedConnection(
          userId,
        );
      if (!admission.allowed) {
        return sendTooManyRequests(
          reply,
          "SSE_CONNECTION_LIMIT_EXCEEDED",
          admission.reason === "USER_LIMIT_EXCEEDED"
            ? "Maximum concurrent notification streams exceeded for this user. Please close existing tabs."
            : "Server notification stream capacity reached. Please try again later.",
        );
      }

      const releaseConnection = admission.release;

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
        const missedResult = await NotificationService.getMissedNotifications(
          tenantId,
          userId,
          lastEventId,
          query.limit,
        );

        const missedNotifications = Array.isArray(missedResult)
          ? missedResult
          : missedResult.notifications;
        const hasMore = Array.isArray(missedResult)
          ? false
          : Boolean(missedResult.hasMore);

        for (const item of missedNotifications) {
          const payload = JSON.stringify({
            type: "NEW_NOTIFICATION",
            notification: item,
          });
          reply.raw.write(
            `id: ${item.id}\nevent: notification\ndata: ${payload}\n\n`,
          );
        }

        if (hasMore) {
          const payload = JSON.stringify({
            type: "MISSED_NOTIFICATIONS_TRUNCATED",
            hasMore: true,
            count: missedNotifications.length,
          });
          reply.raw.write(`event: missed_truncated\ndata: ${payload}\n\n`);
        }
      }

      // Multiplex channel on the shared Redis subscriber hub (user, tenant, and legacy channels)
      const onNotificationMessage = (message: string) => {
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
      };

      const unsubscribeUser =
        await NotificationService.subscribeUserNotifications(
          userId,
          onNotificationMessage,
        );

      const unsubscribeTenant =
        await NotificationService.subscribeTenantNotifications(
          tenantId,
          onNotificationMessage,
        );

      // Keep connection alive with 15-second structured PING frames
      const keepAlive = setInterval(() => {
        try {
          reply.raw.write(
            `event: ping\ndata: ${JSON.stringify({ type: "PING", timestamp: new Date().toISOString() })}\n\n`,
          );
        } catch {
          // Socket might have closed
        }
      }, 15000);

      // Max connection lifetime (30 minutes) to cycle stale / zombie connections gracefully
      const MAX_CONNECTION_LIFETIME_MS = 30 * 60 * 1000;
      const maxLifetimeTimer = setTimeout(() => {
        try {
          reply.raw.write(
            `event: reconnect\ndata: ${JSON.stringify({ type: "RECONNECT_REQUESTED", reason: "MAX_LIFETIME_REACHED" })}\n\n`,
          );
          reply.raw.end();
        } catch {
          // Connection already terminated
        }
      }, MAX_CONNECTION_LIFETIME_MS);

      let isClosed = false;
      const handleClose = async () => {
        if (isClosed) return;
        isClosed = true;

        clearInterval(keepAlive);
        clearTimeout(maxLifetimeTimer);
        if (releaseConnection) {
          await releaseConnection();
        }

        try {
          await Promise.allSettled([unsubscribeUser(), unsubscribeTenant()]);
        } catch (err) {
          request.log.error(
            { err, userId, tenantId },
            "Error unsubscribing notification SSE stream on close",
          );
        }

        if (!reply.raw.writableEnded) {
          reply.raw.end();
        }
      };

      request.raw.on("close", () => {
        void handleClose();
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
      const { userId: targetUserId } = userIdParamSchema.parse(request.params);

      await checkUserAccess(request, targetUserId, tenantId);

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
      const { userId: targetUserId } = userIdParamSchema.parse(request.params);

      await checkUserAccess(request, targetUserId, tenantId);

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
      const { userId: targetUserId } = userIdParamSchema.parse(request.params);

      await checkUserAccess(request, targetUserId, tenantId);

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
      const { userId: targetUserId } = userIdParamSchema.parse(request.params);

      await checkUserAccess(request, targetUserId, tenantId);

      const result = await NotificationService.resetPreferences(
        tenantId,
        targetUserId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.addHook("onClose", async () => {
    await NotificationService.notificationSubscriberHub.close();
  });
};
