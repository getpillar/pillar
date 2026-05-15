import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../common/schemas/common.schema.js";
import {
  CreateUtilityLocateSchema,
  UpdateUtilityLocateSchema,
} from "@buildtrack/shared";

export const utilityLocateRoutes: FastifyPluginAsync = async (fastify) => {
  // List utility locates for a project
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const locates = await fastify.prisma.utilityLocate.findMany({
      where: {
        projectId,
        tenantId,
      },
      include: {
        requestedBy: { select: { id: true, name: true } },
      },
      orderBy: [{ createdAt: "desc" }],
    });

    return reply.send({ success: true, data: locates });
  });

  // Get single utility locate
  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const locate = await fastify.prisma.utilityLocate.findFirst({
      where: { id, tenantId },
      include: {
        requestedBy: { select: { id: true, name: true } },
      },
    });

    if (!locate) {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Utility locate ticket not found",
        },
      });
    }

    return reply.send({ success: true, data: locate });
  });

  // Create utility locate
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = CreateUtilityLocateSchema.parse(request.body);

    const project = await fastify.prisma.project.findFirst({
      where: { id: body.projectId, tenantId },
    });
    if (!project) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    const locate = await fastify.prisma.utilityLocate.create({
      data: {
        ...body,
        tenantId,
        requestedById: userId,
        requestedAt: body.requestedAt ? new Date(body.requestedAt) : null,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      },
      include: {
        requestedBy: { select: { id: true, name: true } },
      },
    });

    return reply.status(201).send({ success: true, data: locate });
  });

  // Update utility locate
  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = UpdateUtilityLocateSchema.parse(request.body);

    const updateData: Record<string, unknown> = { ...body };
    if (body.requestedAt !== undefined) {
      updateData.requestedAt = body.requestedAt
        ? new Date(body.requestedAt)
        : null;
    }
    if (body.expiresAt !== undefined) {
      updateData.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
    }

    const result = await fastify.prisma.utilityLocate.updateMany({
      where: { id, tenantId },
      data: updateData,
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Utility locate ticket not found",
        },
      });
    }

    const updated = await fastify.prisma.utilityLocate.findFirst({
      where: { id },
      include: {
        requestedBy: { select: { id: true, name: true } },
      },
    });
    return reply.send({ success: true, data: updated });
  });

  // Delete utility locate
  fastify.delete("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.utilityLocate.deleteMany({
      where: { id, tenantId },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Utility locate ticket not found",
        },
      });
    }

    return reply.status(204).send();
  });
};
