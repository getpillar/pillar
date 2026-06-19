import type { FastifyPluginAsync } from "fastify";
import { projectIdParamSchema } from "../../../common/schemas/common.schema.js";
import * as SafetyIntelligenceService from "../services/safety-intelligence.service.js";

export const safetyIntelligenceRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post("/project/:projectId/snapshot", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId as string;

    const result = await SafetyIntelligenceService.createSafetySnapshot(
      projectId,
      tenantId,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/project/:projectId/dashboard", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId as string;

    const result = await SafetyIntelligenceService.getSafetyDashboard(
      projectId,
      tenantId,
    );

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/project/:projectId/trends", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId as string;

    const result = await SafetyIntelligenceService.getSafetyTrends(
      projectId,
      tenantId,
    );

    return reply.send({ success: true, data: result.data });
  });
};
