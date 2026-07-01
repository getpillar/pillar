import type { FastifyPluginAsync } from "fastify";
import { CreateCheckRunSchema, AddCheckRunItemSchema } from "@pillar/shared";
import * as CheckRunService from "../services/check-run.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";
import { requireTenant, requireUser } from "../../../plugins/tenant.plugin.js";

export const checkRunRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const result = await CheckRunService.getCheckRuns(tenantId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId!;

    const result = await CheckRunService.getCheckRunById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Check run not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", { preHandler: [requireTenant, requireUser] }, async (request, reply) => {
    const tenantId = request.tenantId!;
    const userId = request.userId!;

    const body = CreateCheckRunSchema.parse(request.body);

    const result = await CheckRunService.createCheckRun({
      ...body,
      tenantId,
      userId,
    });

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.post("/:id/items", { preHandler: [requireTenant, requireUser] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId!;

    const body = AddCheckRunItemSchema.parse(request.body);

    const result = await CheckRunService.addCheckRunItem(id, tenantId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Check run not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.post("/:id/approve", { preHandler: [requireTenant, requireUser] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId!;
    const userId = request.userId!;

    const result = await CheckRunService.approveCheckRun(id, tenantId, userId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Check run not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/process", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId!;

    const result = await CheckRunService.processCheckRun(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Check run not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id/items/:itemId",
    { preHandler: [requireTenant, requireRoles(["owner", "admin"])] },
    async (request, reply) => {
    const { id, itemId } = request.params as { id: string; itemId: string };
    const tenantId = request.tenantId!;

    const result = await CheckRunService.deleteCheckRunItem(
      id,
      itemId,
      tenantId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Check run or item not found" },
      });
    }

    return reply.send({ success: true });
  });

  fastify.get("/pending-payables", { preHandler: [requireTenant] }, async (request, reply) => {
    const tenantId = request.tenantId!;

    const result = await CheckRunService.getPendingPayables(tenantId);

    return reply.send({ success: true, data: result.data });
  });
};
