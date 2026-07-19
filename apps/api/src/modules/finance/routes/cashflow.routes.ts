import type { FastifyPluginAsync } from "fastify";
import { getLatestCashFlowForecast } from "@/modules/finance/services/cashflow.service.js";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { sendSuccess } from "@/common/utils/response.util.js";

export const cashFlowRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId/cash-flow",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { projectId } = request.params as { projectId: string };

      const forecast = await getLatestCashFlowForecast(projectId, tenantId);

      return sendSuccess(reply, forecast);
    },
  );

  fastify.post(
    "/projects/:projectId/cash-flow/generate",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { projectId } = request.params as { projectId: string };

      await fastify.queues.background.add("generate-cashflow-forecast", {
        projectId,
        tenantId,
      });

      return sendSuccess(reply, {
        message: "Cash flow forecast generation queued successfully.",
      });
    },
  );
};
