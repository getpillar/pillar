import type { FastifyPluginAsync } from "fastify";
import { idParamSchema } from "../../../common/schemas/common.schema.js";
import {
  createWorkerSchema,
  updateWorkerSchema,
  createWorkerSkillSchema,
} from "@pillar/shared";
import * as WorkerService from "../services/worker.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";
import { requireTenant } from "../../../plugins/tenant.plugin.js";

export const workerRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const result = await WorkerService.getWorkers(tenantId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

    const result = await WorkerService.getWorkerById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Worker not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const body = createWorkerSchema.parse(request.body);

    const result = await WorkerService.createWorker({
      ...body,
      tenantId,
    });

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;
    const body = updateWorkerSchema.parse(request.body);

    const result = await WorkerService.updateWorker(id, tenantId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Worker not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: [requireTenant, requireRoles(["owner", "admin"])] },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

    const result = await WorkerService.deleteWorker(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Worker not found" },
      });
    }

    return reply.status(204).send();
  });

  fastify.post("/:id/skills", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;
    const body = createWorkerSkillSchema.parse(request.body);

    const result = await WorkerService.createWorkerSkill(id, tenantId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Worker not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id/skills/:skillId",
    { preHandler: [requireTenant, requireRoles(["owner", "admin"])] },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const { skillId } = request.params as { skillId: string };
    const tenantId = request.tenantId!;

    const result = await WorkerService.deleteWorkerSkill(id, skillId, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Worker not found" },
      });
    }

    return reply.status(204).send();
  });
};
