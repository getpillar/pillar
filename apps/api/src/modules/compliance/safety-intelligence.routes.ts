import type { FastifyPluginAsync } from "fastify";
import { projectIdParamSchema } from "../../common/schemas/common.schema.js";
import { generateSafetyRiskSnapshot } from "./safety-risk-engine.js";

export const safetyIntelligenceRoutes: FastifyPluginAsync = async (fastify) => {
  // Generate snapshot
  fastify.post("/project/:projectId/snapshot", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId as string;

    const snapshot = await generateSafetyRiskSnapshot(fastify.prisma, tenantId, projectId);

    return reply.send({ success: true, data: snapshot });
  });

  // Get dashboard summary
  fastify.get("/project/:projectId/dashboard", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId as string;

    // Get latest snapshot
    let snapshot = await fastify.prisma.safetyRiskSnapshot.findFirst({
      where: { projectId, tenantId },
      orderBy: { snapshotDate: "desc" },
    });

    if (!snapshot) {
      // Generate one if none exists
      snapshot = await generateSafetyRiskSnapshot(fastify.prisma, tenantId, projectId);
    }

    return reply.send({ success: true, data: snapshot });
  });

  // Get trends
  fastify.get("/project/:projectId/trends", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId as string;

    const snapshots = await fastify.prisma.safetyRiskSnapshot.findMany({
      where: { projectId, tenantId },
      orderBy: { snapshotDate: "asc" },
      take: 12, // Last 12 snapshots
    });

    return reply.send({ success: true, data: snapshots });
  });
};
