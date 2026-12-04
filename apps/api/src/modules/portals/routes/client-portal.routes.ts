import type { FastifyPluginAsync } from "fastify";
import {
  tokenParamSchema,
  projectIdParamSchema,
  clientPortalPhotosQuerySchema,
  clientPortalUpdatesQuerySchema,
} from "@/modules/portals/schemas/client-portal.schema.js";
import * as ClientPortalService from "@/modules/portals/services/client-portal.service.js";
import { Role } from "@pillar/shared";
import { requireProjectAccess, requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendNotFound,
  sendTooManyRequests,
} from "@/common/utils/response.util.js";
import { RateLimiter } from "@/common/utils/rate-limiter.util.js";

const clientPortalTags = ["Client Portal"];

// Rate limiter for unauthenticated public portal links (60 requests per minute per IP)
const clientViewLimiter = new RateLimiter(60, 60 * 1000, "rl:client-view:");

const clientViewRateLimitConfig = {
  config: {
    rateLimit: {
      max: 60,
      timeWindow: "1 minute",
    },
  },
};

export const clientPortalRoutes: FastifyPluginAsync = async (fastify) => {
  // 1. Enable client access link for a project
  fastify.post(
    "/projects/:projectId/enable",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        requireProjectAccess(),
      ],
      schema: {
        tags: clientPortalTags,
        summary:
          "Enable public view link access for a project and generate access token",
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ClientPortalService.enableClientAccess(
        projectId,
        tenantId!,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 2. Disable client access link for a project
  fastify.post(
    "/projects/:projectId/disable",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        requireProjectAccess(),
      ],
      schema: {
        tags: clientPortalTags,
        summary: "Revoke public client access link for a project",
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      await ClientPortalService.disableClientAccess(projectId, tenantId!);

      return sendSuccess(reply, { message: "Client access disabled" });
    },
  );

  // 3. Regenerate access token for a project
  fastify.post(
    "/projects/:projectId/regenerate",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
        requireProjectAccess(),
      ],
      schema: {
        tags: clientPortalTags,
        summary: "Regenerate client access token and invalidate previous link",
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ClientPortalService.regenerateAccessToken(
        projectId,
        tenantId!,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project or client access is not enabled");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 4. Public View: Project Overview
  fastify.get(
    "/view/:token",
    {
      ...clientViewRateLimitConfig,
      schema: {
        tags: clientPortalTags,
        summary: "Public read-only overview of a project by access token",
        params: tokenParamSchema,
      },
    },
    async (request, reply) => {
      if (!(await clientViewLimiter.check(request.ip))) {
        return sendTooManyRequests(
          reply,
          "RATE_LIMITED",
          "Too many requests to client portal. Please try again later.",
        );
      }

      const { token } = tokenParamSchema.parse(request.params);
      const result = await ClientPortalService.getProjectOverview(token);

      if (result.error === "INVALID_TOKEN") {
        return sendNotFound(reply, "Access link");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 5. Public View: Project Progress & Milestones
  fastify.get(
    "/view/:token/progress",
    {
      ...clientViewRateLimitConfig,
      schema: {
        tags: clientPortalTags,
        summary:
          "Public read-only progress metrics and task milestones by access token",
        params: tokenParamSchema,
      },
    },
    async (request, reply) => {
      if (!(await clientViewLimiter.check(request.ip))) {
        return sendTooManyRequests(
          reply,
          "RATE_LIMITED",
          "Too many requests to client portal. Please try again later.",
        );
      }

      const { token } = tokenParamSchema.parse(request.params);
      const result = await ClientPortalService.getProjectProgress(token);

      if (result.error === "INVALID_TOKEN") {
        return sendNotFound(reply, "Access link");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 6. Public View: Photos
  fastify.get(
    "/view/:token/photos",
    {
      ...clientViewRateLimitConfig,
      schema: {
        tags: clientPortalTags,
        summary: "Public project progress and completion photos",
        params: tokenParamSchema,
        querystring: clientPortalPhotosQuerySchema,
      },
    },
    async (request, reply) => {
      if (!(await clientViewLimiter.check(request.ip))) {
        return sendTooManyRequests(
          reply,
          "RATE_LIMITED",
          "Too many requests to client portal. Please try again later.",
        );
      }

      const { token } = tokenParamSchema.parse(request.params);
      const query = clientPortalPhotosQuerySchema.parse(request.query ?? {});

      const result = await ClientPortalService.getProjectPhotos(
        token,
        query.category,
        query.limit,
      );

      if (result.error === "INVALID_TOKEN") {
        return sendNotFound(reply, "Access link");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 7. Public View: Timeline
  fastify.get(
    "/view/:token/timeline",
    {
      ...clientViewRateLimitConfig,
      schema: {
        tags: clientPortalTags,
        summary: "Public high-level project timeline and major task schedule",
        params: tokenParamSchema,
      },
    },
    async (request, reply) => {
      if (!(await clientViewLimiter.check(request.ip))) {
        return sendTooManyRequests(
          reply,
          "RATE_LIMITED",
          "Too many requests to client portal. Please try again later.",
        );
      }

      const { token } = tokenParamSchema.parse(request.params);
      const result = await ClientPortalService.getProjectTimeline(token);

      if (result.error === "INVALID_TOKEN") {
        return sendNotFound(reply, "Access link");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 8. Public View: Project Updates
  fastify.get(
    "/view/:token/updates",
    {
      ...clientViewRateLimitConfig,
      schema: {
        tags: clientPortalTags,
        summary: "Public client-facing project status announcements",
        params: tokenParamSchema,
        querystring: clientPortalUpdatesQuerySchema,
      },
    },
    async (request, reply) => {
      if (!(await clientViewLimiter.check(request.ip))) {
        return sendTooManyRequests(
          reply,
          "RATE_LIMITED",
          "Too many requests to client portal. Please try again later.",
        );
      }

      const { token } = tokenParamSchema.parse(request.params);
      const query = clientPortalUpdatesQuerySchema.parse(request.query ?? {});

      const result = await ClientPortalService.getProjectUpdates(
        token,
        query.limit,
      );

      if (result.error === "INVALID_TOKEN") {
        return sendNotFound(reply, "Access link");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // 9. Public View: High-level Budget Summary
  fastify.get(
    "/view/:token/budget",
    {
      ...clientViewRateLimitConfig,
      schema: {
        tags: clientPortalTags,
        summary: "Public aggregate project budget and overall spend percentage",
        params: tokenParamSchema,
      },
    },
    async (request, reply) => {
      if (!(await clientViewLimiter.check(request.ip))) {
        return sendTooManyRequests(
          reply,
          "RATE_LIMITED",
          "Too many requests to client portal. Please try again later.",
        );
      }

      const { token } = tokenParamSchema.parse(request.params);
      const result = await ClientPortalService.getProjectBudget(token);

      if (result.error === "INVALID_TOKEN") {
        return sendNotFound(reply, "Access link");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
