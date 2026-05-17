import type { FastifyPluginAsync } from "fastify";
import { idParamSchema } from "../../common/schemas/common.schema.js";
import {
  createWorkerSchema,
  updateWorkerSchema,
  createWorkerSkillSchema,
} from "@buildtrack/shared";

export const workerRoutes: FastifyPluginAsync = async (fastify) => {
  // Get all workers for tenant
  fastify.get("/", async (request, reply) => {
    const tenantId = request.tenantId;

    const workers = await fastify.prisma.worker.findMany({
      where: { tenantId, isActive: true },
      include: {
        skills: true,
      },
      orderBy: [{ createdAt: "desc" }],
    });

    return reply.send({ success: true, data: workers });
  });

  // Get single worker
  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const worker = await fastify.prisma.worker.findFirst({
      where: { id, tenantId },
      include: {
        skills: true,
        shifts: {
          where: {
            shiftDate: { gte: new Date() },
          },
          orderBy: { shiftDate: "asc" },
          take: 10,
        },
      },
    });

    if (!worker) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Worker not found" },
      });
    }

    return reply.send({ success: true, data: worker });
  });

  // Create worker
  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = createWorkerSchema.parse(request.body);

    const worker = await fastify.prisma.worker.create({
      data: {
        tenantId,
        ...body,
      },
    });

    return reply.status(201).send({ success: true, data: worker });
  });

  // Update worker
  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateWorkerSchema.parse(request.body);

    const updateData: Record<string, unknown> = { ...body };

    const result = await fastify.prisma.worker.updateMany({
      where: { id, tenantId },
      data: updateData,
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Worker not found" },
      });
    }

    const updated = await fastify.prisma.worker.findFirst({
      where: { id },
      include: { skills: true },
    });
    return reply.send({ success: true, data: updated });
  });

  // Delete worker (soft delete)
  fastify.delete("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const result = await fastify.prisma.worker.updateMany({
      where: { id, tenantId },
      data: { isActive: false, status: "terminated" },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Worker not found" },
      });
    }

    return reply.status(204).send();
  });

  // Add skill to worker
  fastify.post("/:id/skills", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = createWorkerSkillSchema.parse(request.body);

    const worker = await fastify.prisma.worker.findFirst({
      where: { id, tenantId },
    });

    if (!worker) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Worker not found" },
      });
    }

    const skill = await fastify.prisma.workerSkill.create({
      data: {
        workerId: id,
        skillName: body.skillName,
        proficiency: body.proficiency,
        certRequired: body.certRequired,
      },
    });

    return reply.status(201).send({ success: true, data: skill });
  });

  // Remove skill
  fastify.delete("/:id/skills/:skillId", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const { skillId } = request.params as { skillId: string };
    const tenantId = request.tenantId;

    const worker = await fastify.prisma.worker.findFirst({
      where: { id, tenantId },
    });

    if (!worker) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Worker not found" },
      });
    }

    await fastify.prisma.workerSkill.deleteMany({
      where: { id: skillId, workerId: id },
    });

    return reply.status(204).send();
  });
};
