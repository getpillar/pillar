import type { FastifyPluginAsync } from "fastify";
import { Role } from "@pillar/shared";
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

      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;
      const filters = {
        projectId: query.projectId,
        days: query.days,
        category: query.category,
      };
      const result = isAdmin
        ? await getEquipmentUtilizationSummary(tenantId, filters)
        : await getEquipmentUtilizationSummary(tenantId, filters, {
            userId: request.userId,
            userRole: request.userRole,
          });

      return sendSuccess(reply, result.data);
    },
  );
};
