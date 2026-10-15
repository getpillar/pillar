import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { Role } from "@pillar/shared";
import { successResponseSchema } from "@/common/schemas/common.schema.js";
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

const bottleneckQuerySchema = z.object({
  projectId: z.string().uuid("Invalid project ID").optional(),
});

export const documentApprovalBottleneckRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  fastify.get(
    "/approvals/bottlenecks",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Document Approvals"],
        summary: "Get document approval bottleneck summary",
        querystring: bottleneckQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = bottleneckQuerySchema.parse(request.query || {});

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
      schema: {
        tags: ["Document Approvals"],
        summary: "Trigger reminders for pending document approvals",
        querystring: bottleneckQuerySchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = bottleneckQuerySchema.parse(request.query || {});

      try {
        const result = await remindPendingApprovals(tenantId, query.projectId);

        request.log.info(
          {
            tenantId,
            userId: request.userId,
            projectId: query.projectId,
            remindedCount: result.data.remindedCount,
            totalPendingStalled: result.data.totalPendingStalled,
          },
          "[DocumentApprovals] Approval reminders triggered",
        );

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
