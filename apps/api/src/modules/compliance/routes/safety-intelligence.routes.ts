import type { FastifyPluginAsync } from "fastify";
import { projectIdParamSchema } from "@/common/schemas/common.schema.js";
import * as SafetyIntelligenceService from "@/modules/compliance/services/safety-intelligence.service.js";
import {
  requireTenant,
  requireUser,
  requireTenantId,
} from "@/plugins/tenant.plugin.js";
import { requireRoles } from "@/plugins/rbac.plugin.js";
import { Role } from "@pillar/shared";
import { sendSuccess } from "@/common/utils/response.util.js";

export const safetyIntelligenceRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/project/:projectId/snapshot",
    {
      preHandler: [
        requireTenant,
        requireUser,
        requireRoles([Role.Owner, Role.Admin, Role.Manager]),
      ],
    },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SafetyIntelligenceService.createSafetySnapshot(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/project/:projectId/dashboard",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SafetyIntelligenceService.getSafetyDashboard(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );

  fastify.get(
    "/project/:projectId/trends",
    { preHandler: [requireTenant] },
    async (request, reply) => {
      const { projectId } = projectIdParamSchema.parse(request.params);
      const tenantId = requireTenantId(request);

      const result = await SafetyIntelligenceService.getSafetyTrends(
        projectId,
        tenantId,
      );

      return sendSuccess(reply, result.data);
    },
  );
};
