import type { FastifyPluginAsync } from "fastify";
import { Role } from "@pillar/shared";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import {
  getCycleTimeIntelligence,
  checkOverdueAndEscalate,
} from "@/modules/rfis/services/rfi-cycle-time.service.js";
import { sendSuccess, sendBadRequest } from "@/common/utils/response.util.js";

export const rfiCycleTimeRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/cycle-time",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as { projectId?: string };

      const result = await getCycleTimeIntelligence(tenantId, query.projectId);
      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/cycle-time/escalate",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      try {
        const result = await checkOverdueAndEscalate(tenantId);
        return sendSuccess(reply, result.data);
      } catch (error: unknown) {
        return sendBadRequest(
          reply,
          "ESCALATION_FAILED",
          error instanceof Error
            ? error.message
            : "Failed to trigger escalations",
        );
      }
    },
  );
};
