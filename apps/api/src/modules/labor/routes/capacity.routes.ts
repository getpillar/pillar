import type { FastifyPluginAsync } from "fastify";
import { capacityQuerySchema } from "@pillar/shared";
import * as CapacityService from "@/modules/labor/services/capacity.service.js";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { sendSuccess, sendBadRequest } from "@/common/utils/response.util.js";

export const capacityRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/summary",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const query = capacityQuerySchema.parse(request.query);

      const queryHash = Buffer.from(JSON.stringify(query)).toString("base64");
      const cacheKey = `tenant:${tenantId}:labor:capacity_summary:${queryHash}`;
      const cached = await fastify.cache.get(cacheKey);
      if (cached) {
        return sendSuccess(reply, cached, 200);
      }

      const result = await CapacityService.getCapacitySummary(tenantId, query);

      await fastify.cache.set(cacheKey, result.data, 60);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/burnout-alerts",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const result = await CapacityService.getBurnoutAlerts(tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/availability",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as { date: string; trade?: string };

      const result = await CapacityService.getAvailability(tenantId, query);

      if (result.error === "BAD_REQUEST") {
        return sendBadRequest(reply, "BAD_REQUEST", "date is required");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
