import type { FastifyPluginAsync } from "fastify";
import { Role } from "@pillar/shared";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import { getLatestCashFlowForecast } from "@/modules/finance/services/cashflow.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import { sendSuccess } from "@/common/utils/response.util.js";

const cashFlowTags = ["Finance", "Cash Flow"];

export const cashFlowRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId/cash-flow",
    {
      preHandler: [requireTenant],
      schema: {
        tags: cashFlowTags,
        summary: "Get latest cash flow forecast for a project",
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { projectId } = projectIdParamSchema.parse(request.params);

      const forecast = await getLatestCashFlowForecast(projectId, tenantId);

      return sendSuccess(reply, forecast);
    },
  );

  fastify.post(
    "/projects/:projectId/cash-flow/generate",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        tags: cashFlowTags,
        summary: "Queue cash flow forecast generation",
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { projectId } = projectIdParamSchema.parse(request.params);

      await fastify.queues.analytics.add("generate-cashflow-forecast", {
        projectId,
        tenantId,
      });

      return sendSuccess(reply, {
        message: "Cash flow forecast generation queued successfully.",
      });
    },
  );
};
