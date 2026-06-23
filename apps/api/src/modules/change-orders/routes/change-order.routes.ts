import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../../common/schemas/common.schema.js";
import * as ChangeOrderService from "../services/change-order.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

const createChangeOrderSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().min(1).max(255),
  description: z.string().optional(),
  reason: z.string().optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  estimatedCost: z.number().optional(),
  scheduleDays: z.number().int().optional(),
  scheduleImpact: z.boolean().optional(),
  drawingRef: z.string().max(255).optional(),
  specSection: z.string().max(100).optional(),
  items: z
    .array(
      z.object({
        category: z.enum([
          "labor",
          "materials",
          "equipment",
          "subcontractor",
          "other",
        ]),
        description: z.string().min(1),
        quantity: z.number().positive().optional(),
        unitCost: z.number(),
        budgetItemId: z.string().uuid().optional(),
        notes: z.string().optional(),
      }),
    )
    .optional(),
});

const updateChangeOrderSchema = z.object({
  title: z.string().min(1).max(255).optional(),
  description: z.string().optional(),
  reason: z.string().optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  estimatedCost: z.number().optional(),
  scheduleDays: z.number().int().optional(),
  scheduleImpact: z.boolean().optional(),
  drawingRef: z.string().max(255).optional(),
  specSection: z.string().max(100).optional(),
});

const addItemSchema = z.object({
  category: z.enum([
    "labor",
    "materials",
    "equipment",
    "subcontractor",
    "other",
  ]),
  description: z.string().min(1),
  quantity: z.number().positive().optional(),
  unitCost: z.number(),
  budgetItemId: z.string().uuid().optional(),
  notes: z.string().optional(),
});

const rejectSchema = z.object({
  reason: z.string().min(1),
});

const approveSchema = z.object({
  approvedCost: z.number().optional(),
});

export const changeOrderRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const { status } = request.query as Record<string, string>;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ChangeOrderService.getProjectChangeOrders(
      projectId,
      tenantId,
      { status },
    );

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

    const result = await ChangeOrderService.getChangeOrderById(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Change order not found" },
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

    const body = createChangeOrderSchema.parse(request.body);

    const result = await ChangeOrderService.createChangeOrder({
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

    if (result.error === "INVALID_BUDGET_ITEM") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_BUDGET_ITEM",
          message: "Each linked budget item must belong to this project",
        },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = updateChangeOrderSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ChangeOrderService.updateChangeOrder(
      id,
      tenantId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Change order not found" },
      });
    }

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Only draft or submitted change orders can be edited",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/submit", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ChangeOrderService.submitChangeOrder(id, tenantId);

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Change order not found or not in draft status",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/approve", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const body = approveSchema.parse(request.body ?? {});

    const result = await ChangeOrderService.approveChangeOrder(
      id,
      tenantId,
      userId,
      body,
    );

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Change order not found or not in a reviewable status",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/reject", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const userId = request.userId;

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const body = rejectSchema.parse(request.body);

    const result = await ChangeOrderService.rejectChangeOrder(
      id,
      tenantId,
      userId,
      body,
    );

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Change order not found or not in a reviewable status",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/items", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const body = addItemSchema.parse(request.body);

    const result = await ChangeOrderService.addChangeOrderItem(
      id,
      tenantId,
      body,
    );

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Change order not found or cannot be modified",
        },
      });
    }

    if (result.error === "INVALID_BUDGET_ITEM") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_BUDGET_ITEM",
          message: "Budget item must belong to this project",
        },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id/items/:itemId",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const { itemId } = z
      .object({ itemId: z.string().uuid() })
      .parse(request.params);
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await ChangeOrderService.removeChangeOrderItem(
      id,
      itemId,
      tenantId,
    );

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Change order not found or cannot be modified",
        },
      });
    }

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Item not found" },
      });
    }

    return reply.status(204).send();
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

    const result = await ChangeOrderService.deleteChangeOrder(id, tenantId);

    if (result.error === "INVALID_STATE") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "INVALID_STATE",
          message: "Change order not found or not in draft status",
        },
      });
    }

    return reply.status(204).send();
  });
};
