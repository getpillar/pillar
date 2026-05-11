import type { FastifyPluginAsync } from "fastify";
import {
  idParamSchema,
  projectIdParamSchema,
} from "../../common/schemas/common.schema.js";
import {
  CreateToolCribItemSchema,
  UpdateToolCribItemSchema,
  CreateToolCheckoutSchema,
  ReturnToolCheckoutSchema,
} from "@buildtrack/shared";

export const toolCribRoutes: FastifyPluginAsync = async (fastify) => {
  // List all tool crib items for a project
  fastify.get("/projects/:projectId", async (request, reply) => {
    const { projectId } = projectIdParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const items = await fastify.prisma.toolCribItem.findMany({
      where: { projectId, tenantId, isActive: true },
      include: {
        creator: { select: { id: true, name: true } },
        checkouts: {
          where: { returnedAt: null },
          include: {
            checkedOutBy: { select: { id: true, name: true } },
          },
          orderBy: { checkedOutAt: "desc" },
        },
      },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    });

    return reply.send({ success: true, data: items });
  });

  // Get single item with active checkouts
  fastify.get("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    const item = await fastify.prisma.toolCribItem.findFirst({
      where: { id, tenantId },
      include: {
        creator: { select: { id: true, name: true } },
        project: { select: { id: true, name: true } },
        checkouts: {
          include: {
            checkedOutBy: { select: { id: true, name: true } },
            returnedBy: { select: { id: true, name: true } },
          },
          orderBy: { checkedOutAt: "desc" },
          take: 50,
        },
      },
    });

    if (!item) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool crib item not found" },
      });
    }

    return reply.send({ success: true, data: item });
  });

  // Create a new tool crib item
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

    // Verify project access
    const project = await fastify.prisma.project.findFirst({
      where: { id: body.projectId, tenantId },
    });
    if (!project) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Project not found" },
      });
    }

    // Auto-generate item number
    const count = await fastify.prisma.toolCribItem.count({
      where: { projectId: body.projectId },
    });
    const itemNumber = `TC-${String(count + 1).padStart(3, "0")}`;

    const item = await fastify.prisma.toolCribItem.create({
      data: {
        tenantId,
        projectId: body.projectId,
        itemNumber,
        name: body.name,
        category: body.category,
        description: body.description,
        serialNumber: body.serialNumber,
        quantity: body.quantity,
        availableQty: body.quantity,
        condition: body.condition,
        storageLocation: body.storageLocation,
        notes: body.notes,
        createdBy: userId,
      },
      include: {
        creator: { select: { id: true, name: true } },
      },
    });

    return reply.status(201).send({ success: true, data: item });
  });

  // Update item details
  fastify.patch("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;
    const body = UpdateToolCribItemSchema.parse(request.body);

    // If quantity is being updated, recalculate availableQty
    const updateData: Record<string, unknown> = { ...body };
    if (body.quantity !== undefined) {
      const existing = await fastify.prisma.toolCribItem.findFirst({
        where: { id, tenantId },
      });
      if (!existing) {
        return reply.status(404).send({
          success: false,
          error: { code: "NOT_FOUND", message: "Tool crib item not found" },
        });
      }

      const checkedOut = existing.quantity - existing.availableQty;
      if (body.quantity < checkedOut) {
        return reply.status(400).send({
          success: false,
          error: {
            code: "INVALID_QUANTITY",
            message: `Cannot reduce quantity below ${checkedOut} (currently checked out)`,
          },
        });
      }
      updateData.availableQty = body.quantity - checkedOut;
    }

    const result = await fastify.prisma.toolCribItem.updateMany({
      where: { id, tenantId },
      data: updateData,
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool crib item not found" },
      });
    }

    const updated = await fastify.prisma.toolCribItem.findFirst({
      where: { id },
      include: {
        creator: { select: { id: true, name: true } },
      },
    });

    return reply.send({ success: true, data: updated });
  });

  // Delete item (only if no active checkouts)
  fastify.delete("/:id", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    // Check for active checkouts
    const activeCheckouts = await fastify.prisma.toolCheckout.count({
      where: { toolCribItemId: id, returnedAt: null },
    });

    if (activeCheckouts > 0) {
      return reply.status(400).send({
        success: false,
        error: {
          code: "ACTIVE_CHECKOUTS",
          message: `Cannot delete item with ${activeCheckouts} active checkout(s). Return all items first.`,
        },
      });
    }

    const result = await fastify.prisma.toolCribItem.deleteMany({
      where: { id, tenantId },
    });

    if (result.count === 0) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool crib item not found" },
      });
    }

    return reply.status(204).send();
  });

  // Checkout an item (transactional)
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

    const checkout = await fastify.prisma.$transaction(async (tx) => {
      const item = await tx.toolCribItem.findFirst({
        where: { id, tenantId, isActive: true },
      });

      if (!item) {
        throw Object.assign(new Error("Tool crib item not found"), {
          statusCode: 404,
          code: "NOT_FOUND",
        });
      }

      if (item.availableQty < body.quantity) {
        throw Object.assign(
          new Error(
            `Insufficient quantity. Available: ${item.availableQty}, Requested: ${body.quantity}`,
          ),
          { statusCode: 400, code: "INSUFFICIENT_QUANTITY" },
        );
      }

      // Decrement available quantity
      await tx.toolCribItem.update({
        where: { id },
        data: { availableQty: { decrement: body.quantity } },
      });

      // Create checkout record
      return tx.toolCheckout.create({
        data: {
          tenantId,
          toolCribItemId: id,
          quantity: body.quantity,
          checkedOutById: userId,
          expectedReturnAt: body.expectedReturnAt
            ? new Date(body.expectedReturnAt)
            : null,
          conditionOut: body.conditionOut,
          notesOut: body.notesOut,
        },
        include: {
          checkedOutBy: { select: { id: true, name: true } },
          toolCribItem: {
            select: { id: true, name: true, itemNumber: true },
          },
        },
      });
    });

    return reply.status(201).send({ success: true, data: checkout });
  });

  // Return an item (transactional)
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

    const result = await fastify.prisma.$transaction(async (tx) => {
      const checkout = await tx.toolCheckout.findFirst({
        where: {
          id: body.checkoutId,
          toolCribItemId: id,
          tenantId,
          returnedAt: null,
        },
      });

      if (!checkout) {
        throw Object.assign(
          new Error("Checkout not found or already returned"),
          { statusCode: 404, code: "NOT_FOUND" },
        );
      }

      // Increment available quantity
      await tx.toolCribItem.update({
        where: { id },
        data: {
          availableQty: { increment: checkout.quantity },
          condition: body.conditionIn,
        },
      });

      // Mark checkout as returned
      return tx.toolCheckout.update({
        where: { id: body.checkoutId },
        data: {
          returnedAt: new Date(),
          returnedById: userId,
          conditionIn: body.conditionIn,
          notesIn: body.notesIn,
        },
        include: {
          checkedOutBy: { select: { id: true, name: true } },
          returnedBy: { select: { id: true, name: true } },
          toolCribItem: {
            select: { id: true, name: true, itemNumber: true },
          },
        },
      });
    });

    return reply.send({ success: true, data: result });
  });

  // Get checkout history for an item
  fastify.get("/:id/history", async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const tenantId = request.tenantId;

    // Verify the item belongs to this tenant
    const item = await fastify.prisma.toolCribItem.findFirst({
      where: { id, tenantId },
      select: { id: true },
    });

    if (!item) {
      return reply.status(404).send({
        success: false,
        error: { code: "NOT_FOUND", message: "Tool crib item not found" },
      });
    }

    const history = await fastify.prisma.toolCheckout.findMany({
      where: { toolCribItemId: id, tenantId },
      include: {
        checkedOutBy: { select: { id: true, name: true } },
        returnedBy: { select: { id: true, name: true } },
      },
      orderBy: { checkedOutAt: "desc" },
      take: 100,
    });

    return reply.send({ success: true, data: history });
  });
};
