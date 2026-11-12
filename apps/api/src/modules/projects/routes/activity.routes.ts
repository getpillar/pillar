import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import * as ActivityService from "@/modules/projects/services/activity.service.js";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { sendNotFound, sendSuccess } from "@/common/utils/response.util.js";

const entityParamSchema = z.object({
  entityType: z.string().min(1),
  entityId: z.string().uuid("Invalid entity ID"),
});

export const activityRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const {
        entityType,
        action,
        page = "1",
        limit = "50",
      } = request.query as Record<string, string>;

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

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/recent",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { limit = "20" } = request.query as Record<string, string>;

      const result = await ActivityService.getRecentTenantActivity(
        tenantId,
        limit,
      );

      return sendSuccess(reply, result.data || result);
    },
  );

  fastify.get(
    "/entity/:entityType/:entityId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { entityType, entityId } = entityParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ActivityService.getEntityActivity(
        entityType,
        entityId,
        tenantId,
      );

      return sendSuccess(reply, result.data || result);
    },
  );

  fastify.get(
    "/stats",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { days = "7" } = request.query as { days?: string };

      const result = await ActivityService.getActivityStats(tenantId, days);

      return sendSuccess(reply, result.data || result);
    },
  );
};

export const logActivity = ActivityService.logActivity;
