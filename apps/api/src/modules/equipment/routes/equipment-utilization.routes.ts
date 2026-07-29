import type { FastifyPluginAsync } from "fastify";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { getEquipmentUtilizationSummary } from "@/modules/equipment/services/equipment-utilization.service.js";
import { sendSuccess } from "@/common/utils/response.util.js";

export const equipmentUtilizationRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  fastify.get(
    "/utilization",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as {
        projectId?: string;
        days?: string;
        category?: string;
      };

      const result = await getEquipmentUtilizationSummary(tenantId, {
        projectId: query.projectId,
        days: query.days ? parseInt(query.days, 10) : 30,
        category: query.category,
      });

      return sendSuccess(reply, result.data);
    },
  );
};
