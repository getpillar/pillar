import type { FastifyPluginAsync } from "fastify";
import * as AnalyticsService from "../services/analytics.service.js";
import { getLatestProjectForecast } from "../services/forecaster.service.js";
import { requireTenant } from "../../../plugins/tenant.plugin.js";
import { sendSuccess } from "../../../common/utils/response.util.js";

export const analyticsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/summary", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const cacheKey = `analytics:${tenantId}:summary`;
    const cached = await fastify.cache.get(cacheKey);
    if (cached) {
      return sendSuccess(reply, cached);
    }

    const result = await AnalyticsService.getAnalyticsSummary(tenantId);

    await fastify.cache.set(cacheKey, result.data, 300); // 5 minute TTL for heavy aggregations

    return sendSuccess(reply, result.data);
  });

  fastify.get("/subcontractor-performance", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const cacheKey = `analytics:${tenantId}:subcontractor-performance`;
    const cached = await fastify.cache.get(cacheKey);
    if (cached) {
      return sendSuccess(reply, cached);
    }

    const result = await AnalyticsService.getSubcontractorPerformance(tenantId);

    await fastify.cache.set(cacheKey, result.data, 300); // 5 minute TTL

    return sendSuccess(reply, result.data);
  });

  fastify.get("/projects/:projectId/forecast", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;
    const { projectId } = request.params as { projectId: string };

    const forecast = await getLatestProjectForecast(projectId, tenantId);

    return sendSuccess(reply, forecast);
  });

  fastify.post("/projects/:projectId/forecast/generate", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;
    const { projectId } = request.params as { projectId: string };

    await fastify.queues.background.add("generate-project-forecast", {
      projectId,
      tenantId,
    });

    return sendSuccess(reply, { message: "Forecast generation queued successfully." });
  });
};
