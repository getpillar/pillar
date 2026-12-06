import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { getAuditLogsQuerySchema, Role } from "@pillar/shared";
import { AuditService } from "../services/audit.service.js";
import { requireTenant, requireTenantId } from "@/plugins/tenant.plugin.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import { sendSuccess } from "@/common/utils/response.util.js";

const archiveBodySchema = z.object({
  retentionDays: z.coerce.number().int().min(30).max(3650).optional(),
  dryRun: z.boolean().optional(),
  batchSize: z.coerce.number().int().min(10).max(5000).optional(),
});

const recordParamSchema = z.object({
  model: z.string().min(1, "Model name is required"),
  recordId: z.string().min(1, "Record ID is required"),
});

const verifyIntegrityQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50000).optional(),
});

export const auditRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/archive",
    {
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
      schema: {
        body: archiveBodySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const body = (request.body as z.infer<typeof archiveBodySchema>) || {};

      request.log.info(
        { tenantId, body, userId: request.userId },
        "[AuditRoutes] Audit log archival triggered",
      );

      const { AuditArchivalService } =
        await import("../services/audit-archival.service.js");
      const result = await AuditArchivalService.archiveTenantAuditLogs(
        tenantId,
        body,
      );
      return sendSuccess(reply, result);
    },
  );

  fastify.get(
    "/",
    {
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
      schema: {
        querystring: getAuditLogsQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as z.infer<typeof getAuditLogsQuerySchema>;

      const result = await AuditService.listAuditLogs(tenantId, query);
      return sendSuccess(reply, result);
    },
  );

  fastify.get(
    "/records/:model/:recordId",
    {
      preHandler: [
        requireTenant,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
      schema: {
        params: recordParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const { model, recordId } = request.params as z.infer<
        typeof recordParamSchema
      >;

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
      schema: {
        querystring: getAuditLogsQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as z.infer<typeof getAuditLogsQuerySchema>;

      const csvData = await AuditService.exportAuditLogsCsv(tenantId, query);

      return reply
        .header("Content-Type", "text/csv; charset=utf-8")
        .header("X-Content-Type-Options", "nosniff")
        .header(
          "Content-Disposition",
          `attachment; filename="audit_compliance_report_${Date.now()}.csv"`,
        )
        .send(csvData);
    },
  );

  fastify.get(
    "/verify-integrity",
    {
      preHandler: [requireTenant, requireRoles([Role.Owner, Role.Admin])],
      schema: {
        querystring: verifyIntegrityQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = request.query as z.infer<typeof verifyIntegrityQuerySchema>;

      const report = await AuditService.verifyAuditChain(tenantId, query);
      return sendSuccess(reply, report);
    },
  );
};
