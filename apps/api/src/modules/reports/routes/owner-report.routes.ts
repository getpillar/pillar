import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { Role } from "@pillar/shared";
import {
  CreateOwnerReportSchema,
  OwnerReportsQuerySchema,
} from "@pillar/shared";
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
  sendNoContent,
} from "@/common/utils/response.util.js";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import * as OwnerReportService from "@/modules/reports/services/owner-report.service.js";

const ownerReportTags = ["Reports", "Owner Reports"];

const reportIdParamSchema = projectIdParamSchema.extend({
  reportId: z.string().uuid("Invalid report ID"),
});

export const ownerReportRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", requireTenant);
  fastify.addHook("preHandler", requireUser);

  // Generate a new Owner Weekly Report
  fastify.post(
    "/projects/:projectId/owner-reports",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin, Role.Manager])],
      schema: {
        tags: ownerReportTags,
        summary: "Generate Owner Weekly Report",
        description:
          "Triggers background generation of an Owner Weekly Report PDF for the specified project and date range.",
        params: projectIdParamSchema,
        body: CreateOwnerReportSchema,
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const data = CreateOwnerReportSchema.parse(request.body);

      const result = await OwnerReportService.createOwnerReport(
        tenantId,
        projectId,
        data,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendAccepted(reply, result.data);
    },
  );

  // List all Owner Weekly Reports for a project
  fastify.get(
    "/projects/:projectId/owner-reports",
    {
      schema: {
        tags: ownerReportTags,
        summary: "List Owner Weekly Reports",
        description:
          "Retrieve all generated and in-progress Owner Weekly Reports for a project.",
        params: projectIdParamSchema,
        querystring: OwnerReportsQuerySchema.optional(),
      },
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const rawQuery = request.query as Record<string, unknown> | undefined;
      const query =
        rawQuery && Object.keys(rawQuery).length > 0
          ? OwnerReportsQuerySchema.parse(rawQuery)
          : undefined;

      const result = await OwnerReportService.getOwnerReports(
        tenantId,
        projectId,
        query,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Get a single Owner Weekly Report
  fastify.get(
    "/projects/:projectId/owner-reports/:reportId",
    {
      schema: {
        tags: ownerReportTags,
        summary: "Get Owner Weekly Report",
        description:
          "Retrieve metadata and generated document URL for a specific Owner Weekly Report.",
        params: reportIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId, reportId } = reportIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await OwnerReportService.getOwnerReportById(
        tenantId,
        projectId,
        reportId,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Owner Weekly Report");
      }

      return sendSuccess(reply, result.data);
    },
  );

  // Soft-delete an Owner Weekly Report
  fastify.delete(
    "/projects/:projectId/owner-reports/:reportId",
    {
      preHandler: [requireRoles([Role.Owner, Role.Admin])],
      schema: {
        tags: ownerReportTags,
        summary: "Delete Owner Weekly Report",
        description: "Soft-delete a specific Owner Weekly Report.",
        params: reportIdParamSchema,
      },
    },
    async (request, reply) => {
      const { projectId, reportId } = reportIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await OwnerReportService.deleteOwnerReport(
        tenantId,
        projectId,
        reportId,
      );

      if ("error" in result && result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Owner Weekly Report");
      }

      return sendNoContent(reply);
    },
  );
};
