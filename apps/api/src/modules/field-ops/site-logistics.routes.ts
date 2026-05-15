import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../common/schemas/common.schema.js";
import {
  CreateSiteLogisticsPlanSchema,
  UpdateSiteLogisticsPlanSchema,
} from "@buildtrack/shared";

export const siteLogisticsRoutes: FastifyPluginAsync = async (fastify) => {
  // Get all site logistics plans for a project
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const plans = await fastify.prisma.siteLogisticsPlan.findMany({
      where: { projectId, tenantId },
      orderBy: [{ createdAt: "asc" }],
    });

    return reply.send({ success: true, data: plans });
  });

  // Get single plan
  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const plan = await fastify.prisma.siteLogisticsPlan.findFirst({
      where: { id, tenantId },
    });

    if (!plan) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Site logistics plan not found" },
      });
    }

    return reply.send({ success: true, data: plan });
  });

  // Create new plan
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = CreateSiteLogisticsPlanSchema.parse(request.body);

    const project = await fastify.prisma.project.findFirst({
      where: { id: body.projectId, tenantId },
    });
    if (!project) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    const plan = await fastify.prisma.siteLogisticsPlan.create({
      data: {
        tenantId,
        projectId: body.projectId,
        name: body.name,
      },
    });

    return reply.status(201).send({ success: true, data: plan });
  });

  // Update a plan
  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = UpdateSiteLogisticsPlanSchema.parse(request.body);

    const updateData: Record<string, unknown> = {};
    if (body.name !== undefined) updateData.name = body.name;
    if (body.mapUrl !== undefined) updateData.mapUrl = body.mapUrl;
    if (body.markers !== undefined) updateData.markers = body.markers;

    const result = await fastify.prisma.siteLogisticsPlan.updateMany({
      where: { id, tenantId },
      data: updateData,
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Site logistics plan not found" },
      });
    }

    const updated = await fastify.prisma.siteLogisticsPlan.findFirst({
      where: { id },
    });
    return reply.send({ success: true, data: updated });
  });

  // Delete plan
  fastify.delete("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.siteLogisticsPlan.deleteMany({
      where: { id, tenantId },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Site logistics plan not found" },
      });
    }

    return reply.status(204).send();
  });
};
