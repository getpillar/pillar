import type { FastifyPluginAsync } from "fastify";
import { CreateCheckRunSchema, AddCheckRunItemSchema } from "@pillar/shared";
import * as CheckRunService from "../services/check-run.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

export const checkRunRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await CheckRunService.getCheckRuns(tenantId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await CheckRunService.getCheckRunById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Check run not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const body = CreateCheckRunSchema.parse(request.body);

    const result = await CheckRunService.createCheckRun({
      ...body,
      tenantId,
      userId,
    });

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.post("/:id/items", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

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

  fastify.post("/:id/approve", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const result = await CheckRunService.approveCheckRun(id, tenantId, userId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Check run not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/process", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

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
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id, itemId } = request.params as { id: string; itemId: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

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

  fastify.get("/pending-payables", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await CheckRunService.getPendingPayables(tenantId);

    return reply.send({ success: true, data: result.data });
  });
};
