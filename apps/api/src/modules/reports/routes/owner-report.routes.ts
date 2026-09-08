import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { reportsQueue } from "@/common/queues.js";
import { Role } from "@pillar/shared";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendAccepted,
  sendNotFound,
} from "@/common/utils/response.util.js";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";

const createOwnerReportBodySchema = z.object({
  startDate: z.string().transform((str) => new Date(str)),
  endDate: z.string().transform((str) => new Date(str)),
});

const reportIdParamSchema = projectIdParamSchema.extend({
  reportId: z.string().uuid(),
});

export const ownerReportRoutes: FastifyPluginAsync = async (fastify) => {
  // Generate a new Owner Weekly Report
  fastify.post(
    "/projects/:projectId/owner-reports",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        params: projectIdParamSchema,
        body: z.object({
          startDate: z.string(),
          endDate: z.string(),
        }),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const data = createOwnerReportBodySchema.parse(request.body);

      const report = await fastify.prisma.ownerWeeklyReport.create({
        data: {
          tenantId,
          projectId,
          startDate: data.startDate,
          endDate: data.endDate,
          status: "GENERATING",
        },
      });

      await reportsQueue.add("generate-owner-report", {
        tenantId,
        projectId,
        reportId: report.id,
        startDate: data.startDate,
        endDate: data.endDate,
      });

      return sendAccepted(reply, { id: report.id, status: "DRAFT_PENDING" });
    },
  );

  // List all Owner Weekly Reports for a project
  fastify.get(
    "/projects/:projectId/owner-reports",
    {
      preHandler: [requireTenant],
      schema: {
        params: projectIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const reports = await fastify.prisma.ownerWeeklyReport.findMany({
        where: { tenantId, projectId, deletedAt: null },
        orderBy: { createdAt: "desc" },
      });

      return sendSuccess(reply, reports);
    },
  );

  // Get a single Owner Weekly Report
  fastify.get(
    "/projects/:projectId/owner-reports/:reportId",
    {
      preHandler: [requireTenant],
      schema: {
        params: reportIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId, reportId } = reportIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const report = await fastify.prisma.ownerWeeklyReport.findFirst({
        where: { id: reportId, tenantId, projectId, deletedAt: null },
      });

      if (!report) {
        return sendNotFound(reply, "Owner Weekly Report");
      }

      return sendSuccess(reply, report);
    },
  );
};
