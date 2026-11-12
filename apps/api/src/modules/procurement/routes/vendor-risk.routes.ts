import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { createVendorPerformanceLogSchema, Role } from "@pillar/shared";
import * as VendorRiskService from "@/modules/procurement/services/vendor-risk.service.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
  requireUserId,
} from "@/plugins/tenant.plugin.js";
import {
  sendSuccess,
  sendCreated,
  sendNotFound,
  sendBadRequest,
} from "@/common/utils/response.util.js";

export const vendorRiskRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/leaderboard",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const tenantId = requireTenantId(request);

      const result = await VendorRiskService.getLeaderboard(tenantId);

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/vendors/:vendorId/profile",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { vendorId } = request.params as { vendorId: string };
      const tenantId = requireTenantId(request);

      const result = await VendorRiskService.getVendorProfile(
        vendorId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Vendor");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/vendors/:vendorId/logs",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { vendorId } = request.params as { vendorId: string };
      const tenantId = requireTenantId(request);

      const schema = z.object({
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
        category: z.string().optional(),
      });

      const query = schema.parse(request.query);

      const result = await VendorRiskService.getVendorLogs(
        vendorId,
        tenantId,
        query,
      );

      if ("error" in result) {
        return sendNotFound(reply, "Vendor");
      }

      return sendSuccess(reply, result);
    },
  );

  fastify.post(
    "/vendors/:vendorId/logs",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { vendorId } = request.params as { vendorId: string };
      const tenantId = requireTenantId(request);
      const userId = requireUserId(request);

      const body = createVendorPerformanceLogSchema.parse(request.body);

      const result = await VendorRiskService.createVendorLog({
        ...body,
        vendorId,
        tenantId,
        userId,
      });

      if (!("data" in result)) {
        if (result.error === "BAD_REQUEST") {
          return sendBadRequest(reply, "BAD_REQUEST", result.message);
        }
        return sendNotFound(reply, "Vendor");
      }

      return sendCreated(reply, result.data);
    },
  );

  fastify.post(
    "/vendors/:vendorId/recalculate",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { vendorId } = request.params as { vendorId: string };
      const tenantId = requireTenantId(request);

      const result = await VendorRiskService.recalculateVendorScore(
        vendorId,
        tenantId,
      );

      if (result.error === "NOT_FOUND") {
        return sendNotFound(reply, "Vendor");
      }

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/concentration/:projectId",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const tenantId = requireTenantId(request);

      const result = await VendorRiskService.getProjectConcentrationRisk(
        projectId,
        tenantId,
      );

      if (!("data" in result)) {
        return sendNotFound(reply, "Project");
      }

      return sendSuccess(reply, result.data);
    },
  );
};
