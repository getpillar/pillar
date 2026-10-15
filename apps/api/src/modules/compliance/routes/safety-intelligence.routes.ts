import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
import {
  projectIdParamSchema,
  successResponseSchema,
} from "@/common/schemas/common.schema.js";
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

    request.log.info(
      { tenantId, projectId },
      "[SafetyIntelligence] Safety snapshot created",
    );

    return sendSuccess(reply, result.data);
  };

  const createSnapshotSchema = {
    tags: ["Safety Intelligence"],
    params: projectIdParamSchema,
    response: {
      200: successResponseSchema(),
    },
  };

  const snapshotPreHandlers = [
    requireTenant,
    requireUser,
    requireRoles([Role.Owner, Role.Admin, Role.Manager]),
    fastify.requireIdempotency,
  ];

  fastify.post(
    "/projects/:projectId/snapshot",
    { preHandler: snapshotPreHandlers, schema: createSnapshotSchema },
    handleCreateSnapshot,
  );
  fastify.post(
    "/project/:projectId/snapshot",
    { preHandler: snapshotPreHandlers, schema: createSnapshotSchema },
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

  const getDashboardSchema = {
    tags: ["Safety Intelligence"],
    params: projectIdParamSchema,
    response: {
      200: successResponseSchema(),
    },
  };

  fastify.get(
    "/projects/:projectId/dashboard",
    { preHandler: [requireTenant], schema: getDashboardSchema },
    handleGetDashboard,
  );
  fastify.get(
    "/project/:projectId/dashboard",
    { preHandler: [requireTenant], schema: getDashboardSchema },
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

  const getTrendsSchema = {
    tags: ["Safety Intelligence"],
    params: projectIdParamSchema,
    response: {
      200: successResponseSchema(),
    },
  };

  fastify.get(
    "/projects/:projectId/trends",
    { preHandler: [requireTenant], schema: getTrendsSchema },
    handleGetTrends,
  );
  fastify.get(
    "/project/:projectId/trends",
    { preHandler: [requireTenant], schema: getTrendsSchema },
    handleGetTrends,
  );
};
