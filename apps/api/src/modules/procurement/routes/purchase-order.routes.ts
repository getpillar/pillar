import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  createPurchaseOrderSchema,
  updatePurchaseOrderSchema,
  createPurchaseOrderItemSchema,
  updatePurchaseOrderItemSchema,
} from "@pillar/shared";
import * as PurchaseOrderService from "../services/purchase-order.service.js";
import { requireRoles } from "../../../plugins/rbac.plugin.js";

export const purchaseOrderRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = request.params as { projectId: string };
    const { status } = request.query as { status?: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await PurchaseOrderService.getPurchaseOrders(
      projectId,
      tenantId,
      { status },
    );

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

    const result = await PurchaseOrderService.getPurchaseOrderById(
      id,
      tenantId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Purchase Order not found" },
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

    const body = createPurchaseOrderSchema.parse(request.body);

    const result = await PurchaseOrderService.createPurchaseOrder({
      ...body,
      tenantId,
      userId,
    });

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId;
    const body = updatePurchaseOrderSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await PurchaseOrderService.updatePurchaseOrder(
      id,
      tenantId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Purchase Order not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.delete(
    "/:id",
    { preHandler: requireRoles(["owner", "admin"]) },
    async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await PurchaseOrderService.deletePurchaseOrder(id, tenantId);

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Purchase Order not found" },
      });
    }

    if (result.error === "BAD_REQUEST") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "BAD_REQUEST",
          message: "Only draft POs can be deleted",
        },
      });
    }

    return reply.status(204).send();
  });

  fastify.post("/:id/items", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId;
    const body = createPurchaseOrderItemSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await PurchaseOrderService.addPurchaseOrderItem(
      id,
      tenantId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Purchase Order not found" },
      });
    }

    return reply.status(201).send({ success: true, data: result.data });
  });

  fastify.patch("/:id/items/:itemId", async (request, reply) => {
    const { id, itemId } = request.params as { id: string; itemId: string };
    const tenantId = request.tenantId;
    const body = updatePurchaseOrderItemSchema.parse(request.body);

    if (!tenantId) {
      return reply.status(400).send({
        success: false,
        error: { code: "NO_TENANT", message: "Tenant context required" },
      });
    }

    const result = await PurchaseOrderService.updatePurchaseOrderItem(
      id,
      itemId,
      tenantId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Purchase Order not found" },
      });
    }

    if (result.error === "ITEM_NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Item not found" },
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

    const result = await PurchaseOrderService.deletePurchaseOrderItem(
      id,
      itemId,
      tenantId,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Purchase Order not found" },
      });
    }

    if (result.error === "ITEM_NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Item not found" },
      });
    }

    return reply.status(204).send();
  });

  fastify.post("/:id/status", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId;
    const userId = request.userId;

    const schema = z.object({
      status: z.enum([
        "draft",
        "submitted",
        "approved",
        "rejected",
        "sent",
        "partially_received",
        "received",
        "closed",
        "void",
      ]),
      notes: z.string().optional(),
    });

    const body = schema.parse(request.body);

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const result = await PurchaseOrderService.changePurchaseOrderStatus(
      id,
      tenantId,
      userId,
      body,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Purchase Order not found" },
      });
    }

    return reply.send({ success: true, data: result.data });
  });

  fastify.post("/:id/receive", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = request.tenantId;
    const userId = request.userId;

    const schema = z.object({
      items: z.array(
        z.object({
          itemId: z.string().uuid(),
          quantityReceived: z.number().min(0),
          notes: z.string().optional(),
        }),
      ),
    });

    const body = schema.parse(request.body);

    if (!tenantId || !userId) {
      return reply.status(401).send({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Context required" },
      });
    }

    const result = await PurchaseOrderService.receivePurchaseOrderItems(
      id,
      tenantId,
      userId,
      body.items,
    );

    if (result.error === "NOT_FOUND") {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Purchase Order not found" },
      });
    }

    if (result.error === "BAD_REQUEST") {
      return reply.status(400).send({
        success: false,
        error: {
          code: "BAD_REQUEST",
          message: "PO must be sent before items can be received",
        },
      });
    }

    return reply.send({ success: true, data: result.data });
  });
};
