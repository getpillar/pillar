import { FastifyPluginAsync } from "fastify";
import { 
  createMaterialItemSchema, 
  updateMaterialItemSchema, 
  createMaterialTransactionSchema,
  CreateMaterialItemInput,
  UpdateMaterialItemInput,
  CreateMaterialTransactionInput
} from "@buildtrack/shared";
import crypto from "crypto";

export const materialRoutes: FastifyPluginAsync = async (fastify) => {
  const { prisma } = fastify;

  // List materials for a project
  fastify.get<{ Params: { projectId: string }; Querystring: { category?: string; status?: string } }>(
    "/projects/:projectId",
    async (request, reply) => {
      const { projectId } = request.params;
      const { category, status } = request.query;
      const tenantId = (request.user as any).tenantId;

      const items = await prisma.materialItem.findMany({
        where: {
          projectId,
          tenantId,
          ...(category && { category }),
          ...(status && { status }),
          isActive: true
        },
        orderBy: { name: 'asc' }
      });

      return reply.send({ data: items });
    }
  );

  // Inventory Dashboard Summary
  fastify.get<{ Params: { projectId: string } }>(
    "/projects/:projectId/summary",
    async (request, reply) => {
      const { projectId } = request.params;
      const tenantId = (request.user as any).tenantId;

      const items = await prisma.materialItem.findMany({
        where: { projectId, tenantId, isActive: true }
      });

      // Calculate total waste this month
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);

      const wasteTransactions = await prisma.materialTransaction.findMany({
        where: {
          materialItem: { projectId, tenantId },
          transactionType: "waste",
          performedAt: { gte: startOfMonth }
        }
      });

      const totalItems = items.length;
      const totalValue = items.reduce((sum, item) => sum + (item.totalValue?.toNumber() || 0), 0);
      const lowStockCount = items.filter(item => item.status === 'low_stock' || item.status === 'out_of_stock').length;
      const wasteThisMonth = wasteTransactions.reduce((sum, tx) => sum + Math.abs(tx.quantity.toNumber()), 0);

      return reply.send({
        data: { totalItems, totalValue, lowStockCount, wasteThisMonth }
      });
    }
  );

  // Reorder Alerts
  fastify.get<{ Params: { projectId: string } }>(
    "/projects/:projectId/reorder-alerts",
    async (request, reply) => {
      const { projectId } = request.params;
      const tenantId = (request.user as any).tenantId;

      const items = await prisma.materialItem.findMany({
        where: {
          projectId,
          tenantId,
          isActive: true,
          status: { in: ['low_stock', 'out_of_stock'] }
        }
      });

      return reply.send({ data: items });
    }
  );

  // Scan QR code
  fastify.get<{ Params: { qrCode: string } }>(
    "/scan/:qrCode",
    async (request, reply) => {
      const { qrCode } = request.params;
      const tenantId = (request.user as any).tenantId;

      const item = await prisma.materialItem.findFirst({
        where: { qrCode, tenantId, isActive: true },
        include: { project: true }
      });

      if (!item) return reply.status(404).send({ error: { message: "Material not found" } });

      return reply.send({ data: item });
    }
  );

  // Get material by ID
  fastify.get<{ Params: { id: string } }>(
    "/:id",
    async (request, reply) => {
      const { id } = request.params;
      const tenantId = (request.user as any).tenantId;

      const item = await prisma.materialItem.findFirst({
        where: { id, tenantId },
        include: { transactions: { orderBy: { performedAt: 'desc' }, take: 10 } }
      });

      if (!item) return reply.status(404).send({ error: { message: "Material not found" } });

      return reply.send({ data: item });
    }
  );

  // Create material item
  fastify.post<{ Body: CreateMaterialItemInput }>(
    "/",
    async (request, reply) => {
      const data = createMaterialItemSchema.parse(request.body);
      const tenantId = (request.user as any).tenantId;
      const createdBy = (request.user as any).id;

      // Auto-generate QR if not provided
      const qrCode = data.qrCode || crypto.randomUUID();

      const item = await prisma.materialItem.create({
        data: {
          ...data,
          tenantId,
          createdBy,
          qrCode,
        }
      });

      return reply.status(201).send({ data: item });
    }
  );

  // Update material item
  fastify.patch<{ Params: { id: string }; Body: UpdateMaterialItemInput }>(
    "/:id",
    async (request, reply) => {
      const { id } = request.params;
      const data = updateMaterialItemSchema.parse(request.body);
      const tenantId = (request.user as any).tenantId;

      const item = await prisma.materialItem.update({
        where: { id, tenantId }, // Ensures tenant isolation, but in Prisma where must be unique. Let's use findFirst then update.
        data
      });

      return reply.send({ data: item });
    }
  );

  // Delete material (soft)
  fastify.delete<{ Params: { id: string } }>(
    "/:id",
    async (request, reply) => {
      const { id } = request.params;
      const tenantId = (request.user as any).tenantId;

      const item = await prisma.materialItem.findFirst({ where: { id, tenantId } });
      if (!item) return reply.status(404).send({ error: { message: "Material not found" } });

      await prisma.materialItem.update({
        where: { id },
        data: { isActive: false }
      });

      return reply.status(204).send();
    }
  );

  // Log transaction
  fastify.post<{ Params: { id: string }; Body: CreateMaterialTransactionInput }>(
    "/:id/transactions",
    async (request, reply) => {
      const { id } = request.params;
      const body = createMaterialTransactionSchema.parse(request.body);
      const tenantId = (request.user as any).tenantId;
      const userId = (request.user as any).id;

      const transaction = await prisma.$transaction(async (tx) => {
        const item = await tx.materialItem.findFirst({
          where: { id, tenantId }
        });

        if (!item) throw new Error("Material not found");

        const previousQty = item.quantityOnHand.toNumber();
        const delta = (body.transactionType === "usage" || body.transactionType === "waste")
          ? -Math.abs(body.quantity as number)
          : Math.abs(body.quantity as number);
        const newQty = previousQty + delta;

        // Create transaction record
        const trx = await tx.materialTransaction.create({
          data: {
            tenantId,
            materialItemId: id,
            transactionType: body.transactionType,
            quantity: body.quantity,
            previousQty,
            newQty,
            referenceNumber: body.referenceNumber,
            location: body.location,
            taskDescription: body.taskDescription,
            fromProjectId: body.fromProjectId,
            toProjectId: body.toProjectId,
            photoUrl: body.photoUrl,
            notes: body.notes,
            performedBy: userId,
            performedAt: new Date(),
          },
        });

        // Update stock level and status
        let status = "in_stock";
        if (newQty <= 0) status = "out_of_stock";
        else if (item.minimumStock && newQty <= item.minimumStock.toNumber()) status = "low_stock";

        const unitCost = item.unitCost ? item.unitCost.toNumber() : 0;
        const totalValue = newQty * unitCost;

        await tx.materialItem.update({
          where: { id },
          data: { quantityOnHand: newQty, status, totalValue },
        });

        return trx;
      });

      return reply.status(201).send({ data: transaction });
    }
  );

  // Get transactions
  fastify.get<{ Params: { id: string } }>(
    "/:id/transactions",
    async (request, reply) => {
      const { id } = request.params;
      const tenantId = (request.user as any).tenantId;

      const transactions = await prisma.materialTransaction.findMany({
        where: { materialItemId: id, tenantId },
        orderBy: { performedAt: 'desc' }
      });

      return reply.send({ data: transactions });
    }
  );

};
