import { FastifyInstance } from "fastify";
import { prisma } from "@buildtrack/database";
import {
  createPurchaseOrderSchema,
  updatePurchaseOrderSchema,
  createPurchaseOrderItemSchema,
  updatePurchaseOrderItemSchema,
  CreatePurchaseOrderInput,
  UpdatePurchaseOrderInput,
  CreatePurchaseOrderItemInput,
  UpdatePurchaseOrderItemInput,
} from "@buildtrack/shared";
import { z } from "zod";

export async function purchaseOrderRoutes(fastify: FastifyInstance) {
  // Helper to generate PO number
  const generatePONumber = async (tenantId: string, projectId: string) => {
    const count = await prisma.purchaseOrder.count({
      where: { tenantId, projectId },
    });
    return `PO-${(count + 1).toString().padStart(3, "0")}`;
  };

  // List POs for a project
  fastify.get(
    "/projects/:projectId",
    {
      schema: {
        params: z.object({ projectId: z.string().uuid() }),
        querystring: z.object({ status: z.string().optional() }),
      },
    },
    async (request, reply) => {
      const { projectId } = request.params as { projectId: string };
      const { status } = request.query as { status?: string };

      const where: Record<string, unknown> = {
        tenantId: request.tenantId!,
        projectId,
      };

      if (status) {
        where.status = status;
      }

      const purchaseOrders = await prisma.purchaseOrder.findMany({
        where,
        include: {
          vendor: {
            select: { id: true, companyName: true, contactName: true },
          },
          requester: {
            select: { id: true, name: true, email: true },
          },
        },
        orderBy: { createdAt: "desc" },
      });

      return reply.send({ data: purchaseOrders });
    }
  );

  // Get single PO
  fastify.get(
    "/:id",
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const purchaseOrder = await prisma.purchaseOrder.findUnique({
        where: {
          id,
          tenantId: request.tenantId!,
        },
        include: {
          items: {
            orderBy: { sortOrder: "asc" },
          },
          statusHistory: {
            orderBy: { createdAt: "desc" },
          },
          vendor: true,
          requester: {
            select: { id: true, name: true, email: true },
          },
          approvedBy: {
            select: { id: true, name: true, email: true },
          },
          budgetItem: {
            select: { id: true, category: true, description: true },
          },
          changeOrder: {
            select: { id: true, coNumber: true, title: true },
          },
        },
      });

      if (!purchaseOrder) {
        return reply.status(404).send({ error: "Purchase Order not found" });
      }

      return reply.send({ data: purchaseOrder });
    }
  );

  // Create PO
  fastify.post(
    "/",
    {
      schema: {
        body: createPurchaseOrderSchema,
      },
    },
    async (request, reply) => {
      const { items, ...data } = request.body as CreatePurchaseOrderInput;

      // Calculate totals if items are provided
      let subtotal = 0;
      if (items && items.length > 0) {
        subtotal = items.reduce((acc, item) => acc + (item.quantity * item.unitCost), 0);
      }

      const taxAmount = subtotal * (data.taxRate ?? 0);
      const totalAmount = subtotal + taxAmount + (data.shippingCost ?? 0);

      const poNumber = await generatePONumber(request.tenantId!, data.projectId);

      const purchaseOrder = await prisma.$transaction(async (tx) => {
        const po = await tx.purchaseOrder.create({
          data: {
            ...data,
            poNumber,
            tenantId: request.tenantId!,
            requestedBy: request.userId!,
            status: "draft",
            subtotal,
            taxAmount,
            totalAmount,
            items: items ? {
              create: items.map(item => ({
                ...item,
                totalCost: item.quantity * item.unitCost,
              })),
            } : undefined,
          },
          include: {
            items: true,
          },
        });

        await tx.purchaseOrderStatusHistory.create({
          data: {
            purchaseOrderId: po.id,
            fromStatus: "",
            toStatus: "draft",
            changedBy: request.userId!,
            notes: "Initial draft created",
          },
        });

        return po;
      });

      return reply.status(201).send({ data: purchaseOrder });
    }
  );

  // Update PO
  fastify.patch(
    "/:id",
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: updatePurchaseOrderSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const data = request.body as UpdatePurchaseOrderInput;

      const existing = await prisma.purchaseOrder.findUnique({
        where: { id, tenantId: request.tenantId! },
        include: { items: true },
      });

      if (!existing) {
        return reply.status(404).send({ error: "Purchase Order not found" });
      }

      // Re-calculate totals if financial fields change
      const subtotal = existing.subtotal;
      const taxRate = data.taxRate !== undefined ? data.taxRate : existing.taxRate;
      const shippingCost = data.shippingCost !== undefined ? data.shippingCost : existing.shippingCost;

      // If we are updating just the header without items changes, subtotal remains the same
      // If items changes were allowed here, we'd need to recalc, but we handle items separately
      
      const taxAmount = Number(subtotal) * Number(taxRate);
      const totalAmount = Number(subtotal) + taxAmount + Number(shippingCost);

      const updated = await prisma.purchaseOrder.update({
        where: { id },
        data: {
          ...data,
          taxAmount,
          totalAmount,
        },
      });

      return reply.send({ data: updated });
    }
  );

  // Delete Draft PO
  fastify.delete(
    "/:id",
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const existing = await prisma.purchaseOrder.findUnique({
        where: { id, tenantId: request.tenantId! },
      });

      if (!existing) {
        return reply.status(404).send({ error: "Purchase Order not found" });
      }

      if (existing.status !== "draft") {
        return reply.status(400).send({ error: "Only draft POs can be deleted" });
      }

      await prisma.purchaseOrder.delete({
        where: { id },
      });

      return reply.status(204).send();
    }
  );

  // Add Item to PO
  fastify.post(
    "/:id/items",
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: createPurchaseOrderItemSchema,
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const data = request.body as Omit<CreatePurchaseOrderItemInput, "purchaseOrderId">;

      const existing = await prisma.purchaseOrder.findUnique({
        where: { id, tenantId: request.tenantId! },
      });

      if (!existing) {
        return reply.status(404).send({ error: "Purchase Order not found" });
      }

      const totalCost = data.quantity * data.unitCost;

      const result = await prisma.$transaction(async (tx) => {
        const item = await tx.purchaseOrderItem.create({
          data: {
            ...data,
            purchaseOrderId: id,
            totalCost,
          },
        });

        // Recalculate PO totals
        const newSubtotal = Number(existing.subtotal) + totalCost;
        const taxAmount = newSubtotal * Number(existing.taxRate);
        const totalAmount = newSubtotal + taxAmount + Number(existing.shippingCost);

        await tx.purchaseOrder.update({
          where: { id },
          data: {
            subtotal: newSubtotal,
            taxAmount,
            totalAmount,
          },
        });

        return item;
      });

      return reply.status(201).send({ data: result });
    }
  );

  // Update Item
  fastify.patch(
    "/:id/items/:itemId",
    {
      schema: {
        params: z.object({
          id: z.string().uuid(),
          itemId: z.string().uuid(),
        }),
        body: updatePurchaseOrderItemSchema,
      },
    },
    async (request, reply) => {
      const { id, itemId } = request.params as { id: string, itemId: string };
      const data = request.body as UpdatePurchaseOrderItemInput;

      const po = await prisma.purchaseOrder.findUnique({
        where: { id, tenantId: request.tenantId! },
      });

      if (!po) {
        return reply.status(404).send({ error: "Purchase Order not found" });
      }

      const existingItem = await prisma.purchaseOrderItem.findUnique({
        where: { id: itemId, purchaseOrderId: id },
      });

      if (!existingItem) {
        return reply.status(404).send({ error: "Item not found" });
      }

      const result = await prisma.$transaction(async (tx) => {
        const quantity = data.quantity !== undefined ? data.quantity : Number(existingItem.quantity);
        const unitCost = data.unitCost !== undefined ? data.unitCost : Number(existingItem.unitCost);
        const newTotalCost = quantity * unitCost;
        const costDifference = newTotalCost - Number(existingItem.totalCost);

        const item = await tx.purchaseOrderItem.update({
          where: { id: itemId },
          data: {
            ...data,
            totalCost: newTotalCost,
          },
        });

        if (costDifference !== 0) {
          const newSubtotal = Number(po.subtotal) + costDifference;
          const taxAmount = newSubtotal * Number(po.taxRate);
          const totalAmount = newSubtotal + taxAmount + Number(po.shippingCost);

          await tx.purchaseOrder.update({
            where: { id },
            data: {
              subtotal: newSubtotal,
              taxAmount,
              totalAmount,
            },
          });
        }

        return item;
      });

      return reply.send({ data: result });
    }
  );

  // Delete Item
  fastify.delete(
    "/:id/items/:itemId",
    {
      schema: {
        params: z.object({
          id: z.string().uuid(),
          itemId: z.string().uuid(),
        }),
      },
    },
    async (request, reply) => {
      const { id, itemId } = request.params as { id: string, itemId: string };

      const po = await prisma.purchaseOrder.findUnique({
        where: { id, tenantId: request.tenantId! },
      });

      if (!po) {
        return reply.status(404).send({ error: "Purchase Order not found" });
      }

      const existingItem = await prisma.purchaseOrderItem.findUnique({
        where: { id: itemId, purchaseOrderId: id },
      });

      if (!existingItem) {
        return reply.status(404).send({ error: "Item not found" });
      }

      await prisma.$transaction(async (tx) => {
        await tx.purchaseOrderItem.delete({
          where: { id: itemId },
        });

        const newSubtotal = Number(po.subtotal) - Number(existingItem.totalCost);
        const taxAmount = newSubtotal * Number(po.taxRate);
        const totalAmount = newSubtotal + taxAmount + Number(po.shippingCost);

        await tx.purchaseOrder.update({
          where: { id },
          data: {
            subtotal: newSubtotal,
            taxAmount,
            totalAmount,
          },
        });
      });

      return reply.status(204).send();
    }
  );

  // Change Status
  fastify.post(
    "/:id/status",
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: z.object({
          status: z.enum(["draft", "submitted", "approved", "rejected", "sent", "partially_received", "received", "closed", "void"]),
          notes: z.string().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const { status, notes } = request.body as { status: string; notes?: string };

      const po = await prisma.purchaseOrder.findUnique({
        where: { id, tenantId: request.tenantId! },
      });

      if (!po) {
        return reply.status(404).send({ error: "Purchase Order not found" });
      }

      if (po.status === status) {
        return reply.send({ data: po });
      }

      const updateData: Record<string, unknown> = { status };

      if (status === "approved") {
        updateData.approvedById = request.userId!;
        updateData.approvedAt = new Date();
      } else if (status === "sent" && !po.orderDate) {
        updateData.orderDate = new Date();
      }

      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.purchaseOrder.update({
          where: { id },
          data: updateData,
        });

        await tx.purchaseOrderStatusHistory.create({
          data: {
            purchaseOrderId: id,
            fromStatus: po.status,
            toStatus: status,
            changedBy: request.userId!,
            notes,
          },
        });

        return result;
      });

      return reply.send({ data: updated });
    }
  );

  // Receive Items
  fastify.post(
    "/:id/receive",
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: z.object({
          items: z.array(
            z.object({
              itemId: z.string().uuid(),
              quantityReceived: z.number().min(0),
              notes: z.string().optional(),
            })
          ),
        }),
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const { items } = request.body as { items: Array<{ itemId: string; quantityReceived: number; notes?: string }> };

      const po = await prisma.purchaseOrder.findUnique({
        where: { id, tenantId: request.tenantId! },
        include: { items: true },
      });

      if (!po) {
        return reply.status(404).send({ error: "Purchase Order not found" });
      }

      if (!["sent", "partially_received"].includes(po.status)) {
        return reply.status(400).send({ error: "PO must be sent before items can be received" });
      }

      const result = await prisma.$transaction(async (tx) => {
        let allReceived = true;
        let anyReceived = false;

        for (const itemUpdate of items) {
          const item = po.items.find(i => i.id === itemUpdate.itemId);
          if (!item) continue;

          const newQtyReceived = Number(item.quantityReceived) + itemUpdate.quantityReceived;

          await tx.purchaseOrderItem.update({
            where: { id: item.id },
            data: {
              quantityReceived: newQtyReceived,
              receivedAt: new Date(),
              notes: itemUpdate.notes ? `${item.notes ? item.notes + '\n' : ''}${new Date().toISOString().split('T')[0]}: ${itemUpdate.notes}` : undefined,
            },
          });

          if (newQtyReceived >= Number(item.quantity)) {
             // this item is fully received
          } else {
             allReceived = false;
          }
          
          if (newQtyReceived > 0) {
            anyReceived = true;
          }
        }

        // Check if all other items are received
        for (const item of po.items) {
           const update = items.find(i => i.itemId === item.id);
           const qtyReceived = update ? Number(item.quantityReceived) + update.quantityReceived : Number(item.quantityReceived);
           
           if (qtyReceived < Number(item.quantity)) {
               allReceived = false;
           }
           if (qtyReceived > 0) {
               anyReceived = true;
           }
        }

        let newStatus = po.status;
        if (allReceived) {
          newStatus = "received";
        } else if (anyReceived) {
          newStatus = "partially_received";
        }

        if (newStatus !== po.status) {
          await tx.purchaseOrder.update({
            where: { id },
            data: {
              status: newStatus,
              actualDelivery: allReceived ? new Date() : null,
            },
          });

          await tx.purchaseOrderStatusHistory.create({
            data: {
              purchaseOrderId: id,
              fromStatus: po.status,
              toStatus: newStatus,
              changedBy: request.userId!,
              notes: "Status updated automatically upon receiving items",
            },
          });
        }

        return tx.purchaseOrder.findUnique({
          where: { id },
          include: { items: true, statusHistory: { orderBy: { createdAt: "desc" } } },
        });
      });

      return reply.send({ data: result });
    }
  );
}
