import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  successResponseSchema,
  paginatedResponseSchema,
} from "@/common/schemas/common.schema.js";
import * as ComplianceDashboardService from "@/modules/compliance/services/compliance-dashboard.service.js";
import { listComplianceAlertsQuerySchema } from "@/modules/compliance/schemas/compliance-dashboard.schema.js";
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

export const complianceDashboardRoutes: FastifyPluginAsync = async (
  fastify,
) => {
  fastify.get(
    "/overview",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Compliance Dashboard"],
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;

      const result = isAdmin
        ? await ComplianceDashboardService.getComplianceOverview(tenantId)
        : await ComplianceDashboardService.getComplianceOverview(tenantId, {
            userId: request.userId,
            userRole: request.userRole,
          });

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/dashboard",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Compliance Dashboard"],
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;

      const result = isAdmin
        ? await ComplianceDashboardService.getDashboardSummary(tenantId)
        : await ComplianceDashboardService.getDashboardSummary(tenantId, {
            userId: request.userId,
            userRole: request.userRole,
          });

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/alerts",
    {
      preHandler: [requireTenant],
      schema: {
        tags: ["Compliance Dashboard"],
        querystring: listComplianceAlertsQuerySchema,
        response: {
          200: paginatedResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const query = listComplianceAlertsQuerySchema.parse(request.query ?? {});
      const isAdmin =
        request.userRole === Role.Owner || request.userRole === Role.Admin;

      const result = isAdmin
        ? await ComplianceDashboardService.getAlerts(tenantId, query)
        : await ComplianceDashboardService.getAlerts(tenantId, query, {
            userId: request.userId,
            userRole: request.userRole,
          });

      return reply.status(200).send({
        success: true,
        data: result.data,
        pagination: result.pagination,
      });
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
      schema: {
        tags: ["Compliance Dashboard"],
        params: idParamSchema,
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await ComplianceDashboardService.acknowledgeAlert(
        id,
        tenantId,
        userId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Alert or not active");
      }

      request.log.info(
        { tenantId, alertId: id, userId },
        "[ComplianceDashboard] Compliance alert acknowledged",
      );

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
      schema: {
        tags: ["Compliance Dashboard"],
        params: idParamSchema,
      },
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

      request.log.info(
        { tenantId, alertId: id },
        "[ComplianceDashboard] Compliance alert dismissed",
      );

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
      schema: {
        tags: ["Compliance Dashboard"],
        response: {
          200: successResponseSchema(),
        },
      },
    },
    async (request, reply) => {
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const result = await ComplianceDashboardService.triggerScan(tenantId);

      if (result.error === "SCAN_FAILED") {
        return sendBadRequest(reply, "INTERNAL_ERROR", "Failed to run scan");
      }

      request.log.info(
        { tenantId, userId },
        "[ComplianceDashboard] Compliance scan triggered",
      );

      return sendSuccess(reply, result.data);
    },
  );
};
