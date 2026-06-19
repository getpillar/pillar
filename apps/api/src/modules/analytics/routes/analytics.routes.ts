import type { FastifyPluginAsync } from "fastify";
import * as AnalyticsService from "../services/analytics.service.js";

export const analyticsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/summary", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await AnalyticsService.getAnalyticsSummary(tenantId);

    return reply.send({
      success: true,
      data: result.data,
    });
  });
};
