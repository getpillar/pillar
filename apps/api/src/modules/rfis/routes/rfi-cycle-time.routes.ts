import type { FastifyPluginAsync } from "fastify";
import { Role, CycleTimeQuerySchema } from "@pillar/shared";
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

const cycleTimeTags = ["RFIs", "Cycle Time"];

export const rfiCycleTimeRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", requireTenant);
  fastify.addHook("preHandler", requireUser);

  fastify.get(
    "/cycle-time",
    {
      schema: {
        tags: cycleTimeTags,
        summary: "Get RFI & Submittal Cycle Time Intelligence",
        description:
          "Retrieve comprehensive cycle time metrics, resolution days, aging distributions, ball-in-court breakdowns, and overall health scores.",
        querystring: CycleTimeQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = CycleTimeQuerySchema.parse(request.query || {});
      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;

      const result = isAdmin
        ? await getCycleTimeIntelligence(tenantId, query.projectId)
        : await getCycleTimeIntelligence(tenantId, query.projectId, {
            userId: request.userId,
            userRole: request.userRole,
          });
      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/cycle-time/escalate",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: cycleTimeTags,
        summary: "Trigger Overdue RFI Escalations",
        description:
          "Scan tenant-scoped open RFIs and Submittals past their due dates and dispatch urgent escalation notifications.",
      },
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
