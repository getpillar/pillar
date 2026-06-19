import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { projectIdParamSchema } from "../../../common/schemas/common.schema.js";
import * as ActivityService from "../services/activity.service.js";

const entityParamSchema = z.object({
  entityType: z.string().min(1),
  entityId: z.string().uuid("Invalid entity ID"),
});

export const activityRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const {
      entityType,
      action,
      page = "1",
      limit = "50",
    } = request.query as Record<string, string>;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ActivityService.getProjectActivity({
      projectId,
      tenantId,
      entityType,
      action,
      page,
      limit,
    });

    return reply.send({ success: true, ...result });
  });

  fastify.get("/recent", async (request, reply) => {
    const tenantId = request.tenantId;
    const { limit = "20" } = request.query as Record<string, string>;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ActivityService.getRecentTenantActivity(
      tenantId,
      limit,
    );

    return reply.send({ success: true, ...result });
  });

  fastify.get("/entity/:entityType/:entityId", async (request, reply) => {
    const { entityType, entityId } = entityParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ActivityService.getEntityActivity(
      entityType,
      entityId,
      tenantId,
    );

    return reply.send({ success: true, ...result });
  });

  fastify.get("/stats", async (request, reply) => {
    const tenantId = request.tenantId;
    const { days = "7" } = request.query as { days?: string };

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ActivityService.getActivityStats(tenantId, days);

    return reply.send({ success: true, ...result });
  });
};

export const logActivity = ActivityService.logActivity;
