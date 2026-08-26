import type { FastifyPluginAsync } from "fastify";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import {
  getProjectEVMMetrics,
  getPortfolioEVMMetrics,
} from "@/modules/analytics/services/evm.service.js";
import {
  sendSuccess,
  sendNotFound,
  sendBadRequest,
} from "@/common/utils/response.util.js";

export const evmRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/evm/projects/:projectId",
    {
      preHandler: [requireTenant],
      schema: {
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      try {
        const result = await getProjectEVMMetrics(tenantId, projectId);
        return sendSuccess(reply, result.data);
      } catch (error: unknown) {
        if (
          error instanceof Error &&
          error.message.includes("Project not found")
        ) {
          return sendNotFound(reply, "Project");
        }
        return sendBadRequest(
          reply,
          "EVM_CALCULATION_FAILED",
          error instanceof Error
            ? error.message
            : "Failed to calculate EVM metrics",
        );
      }
    },
  );

  fastify.get(
    "/evm/portfolio",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      try {
        const result = await getPortfolioEVMMetrics(tenantId);
        return sendSuccess(reply, result.data);
      } catch (error: unknown) {
        return sendBadRequest(
          reply,
          "PORTFOLIO_EVM_FAILED",
          error instanceof Error
            ? error.message
            : "Failed to fetch portfolio EVM metrics",
        );
      }
    },
  );
};
