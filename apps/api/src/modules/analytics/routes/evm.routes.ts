import type { FastifyPluginAsync } from "fastify";
import { Role } from "@pillar/shared";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  getProjectEVMMetrics,
  getPortfolioEVMMetrics,
} from "@/modules/analytics/services/evm.service.js";
import {
  sendSuccess,
  sendNotFound,
  sendBadRequest,
} from "@/common/utils/response.util.js";
import { NotFoundError } from "@/common/errors.js";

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
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      try {
        const result = await getProjectEVMMetrics(tenantId, projectId);
        return sendSuccess(reply, result.data);
      } catch (error: unknown) {
        if (
          error instanceof NotFoundError ||
          (error instanceof Error &&
            error.message.includes("Project not found"))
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
    {
      preHandler: [
        requireTenant,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      try {
        const isAdmin =
          request.userRole === Role.Owner || request.userRole === Role.Admin;
        const result = isAdmin
          ? await getPortfolioEVMMetrics(tenantId)
          : await getPortfolioEVMMetrics(tenantId, {
              userId: request.userId,
              userRole: request.userRole,
            });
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
