import type { FastifyPluginAsync } from "fastify";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import { Role } from "@pillar/shared";
import {
  analyzeBudgetAnomalies,
  detectAndAlertBudgetAnomalies,
} from "@/modules/budget/services/budget-anomaly.service.js";
import { sendSuccess, sendBadRequest } from "@/common/utils/response.util.js";

export const budgetAnomalyRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/projects/:projectId/anomalies",
    {
      preHandler: [requireTenant],
      schema: {
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      const result = await analyzeBudgetAnomalies(tenantId, projectId);
      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/projects/:projectId/anomalies/detect",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      try {
        const result = await detectAndAlertBudgetAnomalies(tenantId, projectId);
        return sendSuccess(reply, result.data);
      } catch (error: unknown) {
        return sendBadRequest(
          reply,
          "ANOMALY_DETECTION_FAILED",
          error instanceof Error
            ? error.message
            : "Failed to run anomaly detection",
        );
      }
    },
  );
};
