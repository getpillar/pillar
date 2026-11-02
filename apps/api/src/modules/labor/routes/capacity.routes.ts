import type { FastifyPluginAsync } from "fastify";
import { successResponseSchema } from "@/common/schemas/common.schema.js";
import { capacityQuerySchema } from "@pillar/shared";
import { availabilityQuerySchema } from "@/modules/labor/schemas/labor.schema.js";
import * as CapacityService from "@/modules/labor/services/capacity.service.js";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { sendSuccess, sendBadRequest } from "@/common/utils/response.util.js";

const capacityTags = ["Labor", "Capacity"];

export const capacityRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/summary",
    {
      preHandler: [requireTenant],
      schema: {
        tags: capacityTags,
        summary: "Get labor capacity summary",
        querystring: capacityQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const query = capacityQuerySchema.parse(request.query);

      const result = await CapacityService.getCapacitySummary(tenantId, query);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/burnout-alerts",
    {
      preHandler: [requireTenant],
      schema: {
        tags: capacityTags,
        summary: "Get burnout risk alerts for workers",
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const result = await CapacityService.getBurnoutAlerts(tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/availability",
    {
      preHandler: [requireTenant],
      schema: {
        tags: capacityTags,
        summary: "Check worker availability by date and trade",
        querystring: availabilityQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = availabilityQuerySchema.parse(request.query);

      const result = await CapacityService.getAvailability(tenantId, query);

      if (result.error === "BAD_REQUEST") {
        return sendBadRequest(reply, "BAD_REQUEST", "date is required");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
