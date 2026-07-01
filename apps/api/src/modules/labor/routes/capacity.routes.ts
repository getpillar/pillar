import type { FastifyPluginAsync } from "fastify";
import { capacityQuerySchema } from "@pillar/shared";
import * as CapacityService from "../services/capacity.service.js";
import { requireTenant } from "../../../plugins/tenant.plugin.js";

export const capacityRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/summary", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const query = capacityQuerySchema.parse(request.query);

    const queryHash = Buffer.from(JSON.stringify(query)).toString("base64");
    const cacheKey = `tenant:${tenantId}:labor:capacity_summary:${queryHash}`;
    const cached = await fastify.cache.get(cacheKey);
    if (cached) {
      return reply.send({ success: true, data: cached, cached: true });
    }

    const result = await CapacityService.getCapacitySummary(tenantId, query);

    await fastify.cache.set(cacheKey, result.data, 60);

    return reply.send({ success: true, data: result.data, cached: false });
  });

  fastify.get("/burnout-alerts", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const result = await CapacityService.getBurnoutAlerts(tenantId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/availability", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;
    const query = request.query as { date: string; trade?: string };

    const result = await CapacityService.getAvailability(tenantId, query);

    if (result.error === "BAD_REQUEST") {
      return reply.status(400).send({
        success: false,
        error: { code: "BAD_REQUEST", message: "date is required" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });
};
