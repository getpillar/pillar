import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { idParamSchema } from "@/common/schemas/common.schema.js";
import * as ComplianceDashboardService from "@/modules/compliance/services/compliance-dashboard.service.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import { Role } from "@pillar/shared";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  sendSuccess,
  sendNotFound,
  sendBadRequest,
  sendNoContent,
} from "@/common/utils/response.util.js";

const listComplianceAlertsQuerySchema = z.object({
  entityType: z.string().optional(),
  severity: z.string().optional(),
  status: z.string().optional(),
  projectId: z.string().uuid().optional(),
});

export const complianceDashboardRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  fastify.get(
    "/overview",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const result =
        await ComplianceDashboardService.getComplianceOverview(tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/dashboard",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const result =
        await ComplianceDashboardService.getDashboardSummary(tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/alerts",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = listComplianceAlertsQuerySchema.parse(request.query ?? {});

      const result = await ComplianceDashboardService.getAlerts(
        tenantId,
        query,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/alerts/:id/acknowledge",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ComplianceDashboardService.acknowledgeAlert(
        id,
        tenantId,
        requireUserId(request),
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Alert or not active");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.post(
    "/alerts/:id/dismiss",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await ComplianceDashboardService.dismissAlert(
        id,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Alert");
      }

      return sendNoContent(reply);
    },
  );

  fastify.post(
    "/scan",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const result = await ComplianceDashboardService.triggerScan(tenantId);

      if (result.error === "SCAN_FAILED") {
        return sendBadRequest(reply, "INTERNAL_ERROR", "Failed to run scan");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
