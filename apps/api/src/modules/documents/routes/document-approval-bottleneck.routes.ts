import type { FastifyPluginAsync } from "fastify";
import { Role } from "@pillar/shared";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import {
  getDocumentApprovalBottleneckSummary,
  remindPendingApprovals,
} from "@/modules/documents/services/document-approval-bottleneck.service.js";
import { sendSuccess, sendBadRequest } from "@/common/utils/response.util.js";

export const documentApprovalBottleneckRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  fastify.get(
    "/approvals/bottlenecks",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as { projectId?: string };

      const result = await getDocumentApprovalBottleneckSummary(
        tenantId,
        query.projectId,
      );
      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/approvals/remind",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as { projectId?: string };

      try {
        const result = await remindPendingApprovals(tenantId, query.projectId);
        return sendSuccess(reply, result.data);
      } catch (error: unknown) {
        return sendBadRequest(
          reply,
          "REMINDER_FAILED",
          error instanceof Error
            ? error.message
            : "Failed to trigger approval reminders",
        );
      }
    },
  );
};
