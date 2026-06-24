import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import {
  CreateToolCribItemSchema,
  UpdateToolCribItemSchema,
  CreateToolCheckoutSchema,
  ReturnToolCheckoutSchema,
} from "../types/tool-crib.types.js";
import * as ToolCribService from "../services/tool-crib.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

export const toolCribRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ToolCribService.getToolCribItems(projectId, tenantId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ToolCribService.getToolCribItemById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool crib item not found" },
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
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const body = CreateToolCribItemSchema.parse(request.body);

    const result = await ToolCribService.createToolCribItem({
      ...body,
      tenantId,
      userId,
    });

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = UpdateToolCribItemSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ToolCribService.updateToolCribItem(id, tenantId, body);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool crib item not found" },
      });
    }

    if (result.error === "INVALID_QUANTITY") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_QUANTITY",
          message: `Cannot reduce quantity below ${result.checkedOut} (currently checked out)`,
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ToolCribService.deleteToolCribItem(id, tenantId);

    if (result.error === "ACTIVE_CHECKOUTS") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "ACTIVE_CHECKOUTS",
          message: `Cannot delete item with ${result.count} active checkout(s). Return all items first.`,
        },
      });
    }

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool crib item not found" },
      });
    }

    return reply.status(204).send();
  });

  fastify.post("/:id/checkout", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const body = CreateToolCheckoutSchema.parse(request.body);

    const result = await ToolCribService.checkoutToolCribItem(
      id,
      tenantId,
      userId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool crib item not found" },
      });
    }

    if (result.error === "INSUFFICIENT_QUANTITY") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INSUFFICIENT_QUANTITY",
          message: `Insufficient quantity. Available: ${result.availableQty}, Requested: ${body.quantity}`,
        },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.post("/:id/return", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "User context required" },
      });
    }

    const body = ReturnToolCheckoutSchema.parse(request.body);

    const result = await ToolCribService.returnToolCribItem(
      id,
      tenantId,
      userId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Checkout not found or already returned",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id/history", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ToolCribService.getToolCribItemHistory(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool crib item not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });
};
