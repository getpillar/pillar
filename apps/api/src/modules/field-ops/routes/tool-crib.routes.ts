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
} from "@pillar/shared";
import * as ToolCribService from "../services/tool-crib.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";
import { requireTenant, requireUser } from "../../../plugins/tenant.plugin.js";

export const toolCribRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", { preHandler: [requireTenant] }, async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

    const result = await ToolCribService.getToolCribItems(projectId, tenantId);

    return reply.send({ success: true, data: result.data });
  });

  fastify.get("/:id", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

    const result = await ToolCribService.getToolCribItemById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool crib item not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/", { preHandler: [requireTenant, requireUser] }, async (request, reply) => {
    const tenantId = request.tenantId!;
    const userId = request.userId!;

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

  fastify.patch("/:id", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;
    const body = UpdateToolCribItemSchema.parse(request.body);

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
    { preHandler: [requireTenant, requireRoles(["owner", "admin"])] },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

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

  fastify.post("/:id/checkout", { preHandler: [requireTenant, requireUser] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;
    const userId = request.userId!;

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

  fastify.post("/:id/return", { preHandler: [requireTenant, requireUser] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;
    const userId = request.userId!;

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

  fastify.get("/:id/history", { preHandler: [requireTenant] }, async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId!;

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
