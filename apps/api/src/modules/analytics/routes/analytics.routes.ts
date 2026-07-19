import type { FastifyPluginAsync } from "fastify";
import * as AnalyticsService from "@/modules/analytics/services/analytics.service.js";
import { getLatestProjectForecast } from "@/modules/analytics/services/forecaster.service.js";
import { getLatestRiskRadar } from "@/modules/analytics/services/risk-radar.service.js";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { sendSuccess, sendBadRequest } from "@/common/utils/response.util.js";

export const analyticsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/summary",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const cacheKey = `analytics:${tenantId}:summary`;
      const cached = await fastify.cache.get(cacheKey);
      if (cached) {
        return sendSuccess(reply, cached);
      }

      const result = await AnalyticsService.getAnalyticsSummary(tenantId);

      await fastify.cache.set(cacheKey, result.data, 300); // 5 minute TTL for heavy aggregations

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/subcontractor-performance",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const cacheKey = `analytics:${tenantId}:subcontractor-performance`;
      const cached = await fastify.cache.get(cacheKey);
      if (cached) {
        return sendSuccess(reply, cached);
      }

      const result =
        await AnalyticsService.getSubcontractorPerformance(tenantId);

      await fastify.cache.set(cacheKey, result.data, 300); // 5 minute TTL

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/projects/:projectId/forecast",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { projectId } = request.params as { projectId: string };

      const forecast = await getLatestProjectForecast(projectId, tenantId);

      return sendSuccess(reply, forecast);
    },
  );

  fastify.post(
    "/projects/:projectId/forecast/generate",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { projectId } = request.params as { projectId: string };

      await fastify.queues.background.add("generate-project-forecast", {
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
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { projectId } = request.params as { projectId: string };

      const riskRadar = await getLatestRiskRadar(projectId, tenantId);

      return sendSuccess(reply, riskRadar);
    },
  );

  fastify.post(
    "/projects/:projectId/risk-radar/generate",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { projectId } = request.params as { projectId: string };

      await fastify.queues.background.add("generate-risk-radar", {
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
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { projectId } = request.params as { projectId: string };

      const cacheKey = `analytics:${tenantId}:${projectId}:task-velocity`;
      const cached = await fastify.cache.get(cacheKey);
      if (cached) {
        return sendSuccess(reply, cached);
      }

      const result = await AnalyticsService.getTaskVelocity(
        projectId,
        tenantId,
      );

      await fastify.cache.set(cacheKey, result.data, 300); // 5 minute TTL

      return sendSuccess(reply, result.data);
    },
  );
  fastify.get(
    "/export/:type",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { type } = request.params as { type: string };

      if (!["portfolio", "expenses", "subcontractors"].includes(type)) {
        return sendBadRequest(reply, "INVALID_INPUT", "Invalid export type");
      }

      const csvData = await AnalyticsService.exportAnalytics(
        tenantId,
        type as "portfolio" | "expenses" | "subcontractors",
      );

      const timestamp = new Date().toISOString().split("T")[0];
      const filename = `analytics-${type}-${timestamp}.csv`;

      reply.header("Content-Type", "text/csv");
      reply.header("Content-Disposition", `attachment; filename="${filename}"`);
      return reply.send(csvData);
    },
  );
};
