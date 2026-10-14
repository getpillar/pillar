import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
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
  const handleCreateSnapshot = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = requireTenantId(request);

    const result = await SafetyIntelligenceService.createSafetySnapshot(
      projectId,
      tenantId,
    );

    return sendSuccess(reply, result.data);
  };

  const snapshotPreHandlers = [
    requireTenant,
    requireUser,
    requireRoles([Role.Owner, Role.Admin, Role.Manager]),
    fastify.requireIdempotency,
  ];

  fastify.post(
    "/projects/:projectId/snapshot",
    { preHandler: snapshotPreHandlers },
    handleCreateSnapshot,
  );
  fastify.post(
    "/project/:projectId/snapshot",
    { preHandler: snapshotPreHandlers },
    handleCreateSnapshot,
  );

  const handleGetDashboard = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = requireTenantId(request);

    const result = await SafetyIntelligenceService.getSafetyDashboard(
      projectId,
      tenantId,
    );

    return sendSuccess(reply, result.data);
  };

  fastify.get(
    "/projects/:projectId/dashboard",
    { preHandler: [requireTenant] },
    handleGetDashboard,
  );
  fastify.get(
    "/project/:projectId/dashboard",
    { preHandler: [requireTenant] },
    handleGetDashboard,
  );

  const handleGetTrends = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = requireTenantId(request);

    const result = await SafetyIntelligenceService.getSafetyTrends(
      projectId,
      tenantId,
    );

    return sendSuccess(reply, result.data);
  };

  fastify.get(
    "/projects/:projectId/trends",
    { preHandler: [requireTenant] },
    handleGetTrends,
  );
  fastify.get(
    "/project/:projectId/trends",
    { preHandler: [requireTenant] },
    handleGetTrends,
  );
};
