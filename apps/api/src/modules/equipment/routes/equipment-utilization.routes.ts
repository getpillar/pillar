import type { FastifyPluginAsync } from "fastify";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { getEquipmentUtilizationSummary } from "@/modules/equipment/services/equipment-utilization.service.js";
import { sendSuccess } from "@/common/utils/response.util.js";
import {
  equipmentUtilizationQuerySchema,
  type EquipmentUtilizationQueryDTO,
} from "@/modules/equipment/schemas/equipment.schema.js";

export const equipmentUtilizationRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  fastify.get(
    "/utilization",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Equipment"],
        summary: "Get equipment fleet utilization and idle cost summary",
        querystring: equipmentUtilizationQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as EquipmentUtilizationQueryDTO;

      const result = await getEquipmentUtilizationSummary(tenantId, {
        projectId: query.projectId,
        days: query.days,
        category: query.category,
      });

      return sendSuccess(reply, result.data);
    },
  );
};
