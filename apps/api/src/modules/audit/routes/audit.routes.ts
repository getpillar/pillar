import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { getAuditLogsQuerySchema, Role } from "@pillar/shared";
import { AuditService } from "../services/audit.service.js";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import { sendSuccess } from "@/common/utils/response.util.js";

const recordParamSchema = z.object({
  model: z.string(),
  recordId: z.string(),
});

export const auditRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    {
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = getAuditLogsQuerySchema.parse(request.query);

      const result = await AuditService.listAuditLogs(tenantId, query);
      return sendSuccess(reply, result);
    },
  );

  fastify.get(
    "/records/:model/:recordId",
    {
      preHandler: [requireTenant],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { model, recordId } = recordParamSchema.parse(request.params);

      const result = await AuditService.getRecordHistory(
        tenantId,
        model,
        recordId,
      );
      return sendSuccess(reply, result);
    },
  );

  fastify.get(
    "/export",
    {
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = getAuditLogsQuerySchema.parse(request.query);

      const csvData = await AuditService.exportAuditLogsCsv(tenantId, query);

      reply
        .header("Content-Type", "text/csv")
        .header(
          "Content-Disposition",
          `attachment; filename="audit_compliance_report_${Date.now()}.csv"`,
        )
        .send(csvData);
    },
  );
};
