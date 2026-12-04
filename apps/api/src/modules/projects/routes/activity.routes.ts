import type { FastifyPluginAsync } from "fastify";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import {
  activityEntityParamSchema,
  activityStatsQuerySchema,
  entityActivityQuerySchema,
  projectActivityQuerySchema,
  recentActivityQuerySchema,
} from "@/modules/projects/schemas/project.schema.js";
import * as ActivityService from "@/modules/projects/services/activity.service.js";
import { setPaginationHeaders } from "@/modules/projects/services/projects.util.js";
import { requireProjectAccess } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireTenantId,
  requireUser,
} from "@/plugins/tenant.plugin.js";
import { sendNotFound, sendSuccess } from "@/common/utils/response.util.js";

const activityTags = ["Projects", "Activity"];

export const activityRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    {
      preHandler: [requireTenant, requireUser, requireProjectAccess()],
      schema: {
        tags: activityTags,
        summary: "Get Project Activity Log",
        params: projectIdParamSchema,
        querystring: projectActivityQuerySchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const { entityType, action, page, limit } =
        projectActivityQuerySchema.parse(request.query ?? {});

      const result = await ActivityService.getProjectActivity({
        projectId,
        tenantId,
        entityType,
        action,
        page,
        limit,
      });

      if ("error" in result) {
        return sendNotFound(reply, "Project");
      }

      setPaginationHeaders(reply, result.data.meta);
      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/recent",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: activityTags,
        summary: "Get Recent Tenant Activity",
        querystring: recentActivityQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { page, limit } = recentActivityQuerySchema.parse(
        request.query ?? {},
      );

      const result = await ActivityService.getRecentTenantActivity(
        tenantId,
        {
          page,
          limit,
        },
        { userId: request.userId, userRole: request.userRole },
      );

      setPaginationHeaders(reply, result.data.meta);
      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/entity/:entityType/:entityId",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: activityTags,
        summary: "Get Entity Activity Log",
        params: activityEntityParamSchema,
        querystring: entityActivityQuerySchema,
      },
    },
    async (request, reply) => {
      const { entityType, entityId } = activityEntityParamSchema.parse(
        request.params,
      );
      const { page, limit } = entityActivityQuerySchema.parse(
        request.query ?? {},
      );
      const tenantId = requireTenantId(request);

      const result = await ActivityService.getEntityActivity(
        entityType,
        entityId,
        tenantId,
        { page, limit },
        { userId: request.userId, userRole: request.userRole },
      );

      setPaginationHeaders(reply, result.data.meta);
      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/stats",
    {
      preHandler: [requireTenant, requireUser],
      schema: {
        tags: activityTags,
        summary: "Get Tenant Activity Statistics",
        querystring: activityStatsQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { days } = activityStatsQuerySchema.parse(request.query ?? {});

      const result = await ActivityService.getActivityStats(tenantId, days, {
        userId: request.userId,
        userRole: request.userRole,
      });

      return sendSuccess(reply, result.data);
    },
  );
};

export const logActivity = ActivityService.logActivity;
