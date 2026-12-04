import { Readable } from "node:stream";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { Role } from "@pillar/shared";
import { prisma } from "@pillar/database";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import * as AnalyticsService from "@/modules/analytics/services/analytics.service.js";
import { getLatestProjectForecast } from "@/modules/analytics/services/forecaster.service.js";
import { getLatestRiskRadar } from "@/modules/analytics/services/risk-radar.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import { sendSuccess, sendNotFound } from "@/common/utils/response.util.js";

const exportTypeParamSchema = z.object({
  type: z.enum(["portfolio", "expenses", "subcontractors"]),
});

export const analyticsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/summary",
    {
      preHandler: [
        requireTenant,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;
      const result = isAdmin
        ? await AnalyticsService.getAnalyticsSummary(tenantId)
        : await AnalyticsService.getAnalyticsSummary(tenantId, {
            userId: request.userId,
            userRole: request.userRole,
          });

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/subcontractor-performance",
    {
      preHandler: [
        requireTenant,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const result =
        await AnalyticsService.getSubcontractorPerformance(tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/forecast",
    {
      preHandler: [requireTenant],
      schema: {
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { projectId } = request.params as z.infer<
        typeof projectIdParamSchema
      >;

      const project = await prisma.project.findFirst({
        where: { id: projectId, tenantId, deletedAt: null },
        select: { id: true },
      });

      if (!project) {
        return sendNotFound(reply, "Project");
      }

      const forecast = await getLatestProjectForecast(projectId, tenantId);

      return sendSuccess(reply, forecast);
    },
  );

  fastify.post(
    "/projects/:projectId/forecast/generate",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { projectId } = request.params as z.infer<
        typeof projectIdParamSchema
      >;

      // Verify project ownership and existence before enqueuing background job
      const project = await prisma.project.findFirst({
        where: { id: projectId, tenantId, deletedAt: null },
        select: { id: true },
      });

      if (!project) {
        return sendNotFound(reply, "Project");
      }

      await fastify.queues.analytics.add("generate-project-forecast", {
        projectId,
        tenantId,
      });

      return sendSuccess(reply, {
        message: "Forecast generation queued successfully.",
      });
    },
  );

  fastify.get(
    "/projects/:projectId/risk-radar",
    {
      preHandler: [requireTenant],
      schema: {
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { projectId } = request.params as z.infer<
        typeof projectIdParamSchema
      >;

      const project = await prisma.project.findFirst({
        where: { id: projectId, tenantId, deletedAt: null },
        select: { id: true },
      });

      if (!project) {
        return sendNotFound(reply, "Project");
      }

      const riskRadar = await getLatestRiskRadar(projectId, tenantId);

      return sendSuccess(reply, riskRadar);
    },
  );

  fastify.post(
    "/projects/:projectId/risk-radar/generate",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { projectId } = request.params as z.infer<
        typeof projectIdParamSchema
      >;

      // Verify project ownership and existence before enqueuing background job
      const project = await prisma.project.findFirst({
        where: { id: projectId, tenantId, deletedAt: null },
        select: { id: true },
      });

      if (!project) {
        return sendNotFound(reply, "Project");
      }

      await fastify.queues.analytics.add("generate-risk-radar", {
        projectId,
        tenantId,
      });

      return sendSuccess(reply, {
        message: "Risk Radar generation queued successfully.",
      });
    },
  );

  fastify.get(
    "/projects/:projectId/task-velocity",
    {
      preHandler: [requireTenant],
      schema: {
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { projectId } = request.params as z.infer<
        typeof projectIdParamSchema
      >;

      const project = await prisma.project.findFirst({
        where: { id: projectId, tenantId, deletedAt: null },
        select: { id: true },
      });

      if (!project) {
        return sendNotFound(reply, "Project");
      }

      const result = await AnalyticsService.getTaskVelocity(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/export/:type",
    {
      preHandler: [
        requireTenant,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        params: exportTypeParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { type } = request.params as z.infer<typeof exportTypeParamSchema>;

      const timestamp = new Date().toISOString().split("T")[0];
      const filename = `analytics-${type}-${timestamp}.csv`;

      reply
        .header("Content-Type", "text/csv; charset=utf-8")
        .header("X-Content-Type-Options", "nosniff")
        .header("Content-Disposition", `attachment; filename="${filename}"`);

      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;
      const accessScope = isAdmin
        ? undefined
        : { userId: request.userId, userRole: request.userRole };

      if (
        "streamAnalyticsExport" in AnalyticsService &&
        typeof AnalyticsService.streamAnalyticsExport === "function"
      ) {
        return reply.send(
          Readable.from(
            accessScope
              ? AnalyticsService.streamAnalyticsExport(
                  tenantId,
                  type,
                  accessScope,
                )
              : AnalyticsService.streamAnalyticsExport(tenantId, type),
          ),
        );
      }

      const csvData = accessScope
        ? await AnalyticsService.exportAnalytics(tenantId, type, accessScope)
        : await AnalyticsService.exportAnalytics(tenantId, type);
      return reply.send(csvData);
    },
  );
};
