import type { FastifyPluginAsync } from "fastify";
import * as AnalyticsService from "../services/analytics.service.js";
import { requireTenant } from "../../../plugins/tenant.plugin.js";

export const analyticsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/summary", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const cacheKey = `analytics:${tenantId}:summary`;
    const cached = await fastify.cache.get(cacheKey);
    if (cached) {
      return reply.send({ success: true, data: cached });
    }

    const result = await AnalyticsService.getAnalyticsSummary(tenantId);

    await fastify.cache.set(cacheKey, result.data, 300); // 5 minute TTL for heavy aggregations

    return reply.send({
      success: true,
      data: result.data,
    });
  });

  fastify.get("/subcontractor-performance", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const cacheKey = `analytics:${tenantId}:subcontractor-performance`;
    const cached = await fastify.cache.get(cacheKey);
    if (cached) {
      return reply.send({ success: true, data: cached });
    }

    const result = await AnalyticsService.getSubcontractorPerformance(tenantId);

    await fastify.cache.set(cacheKey, result.data, 300); // 5 minute TTL

    return reply.send({
      success: true,
      data: result.data,
    });
  });
};
