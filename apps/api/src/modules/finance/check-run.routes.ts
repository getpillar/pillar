import { FastifyPluginAsync } from "fastify";
import { prisma } from "@buildtrack/database";
import { 
  CreateCheckRunSchema,
  AddCheckRunItemSchema
} from "@buildtrack/shared";

export const checkRunRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get("/", async (_request, _reply) => {
    const tenantId = "tenant-1";

    const runs = await prisma.checkRun.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
      include: {
        _count: { select: { items: true } }
      }
    });

    return { data: runs };
  });

  fastify.get("/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const tenantId = "tenant-1";

    const run = await prisma.checkRun.findUnique({
      where: { id, tenantId },
      include: { items: true },
    });

    if (!run) return reply.status(404).send({ error: "Check run not found" });
    return { data: run };
  });

  fastify.post("/", async (request, _reply) => {
    const data = CreateCheckRunSchema.parse(request.body);
    const tenantId = "tenant-1";

    // Auto-generate run number
    const count = await prisma.checkRun.count({ where: { tenantId } });
    const runNumber = `CR-${new Date().getFullYear()}-${String(count + 1).padStart(3, "0")}`;

    const run = await prisma.checkRun.create({
      data: {
        tenantId,
        runNumber,
        title: data.title,
        runDate: new Date(data.runDate),
        paymentMethod: data.paymentMethod,
        bankAccount: data.bankAccount,
        notes: data.notes,
        createdBy: "user-1",
      },
    });

    return { data: run };
  });

  fastify.post("/:id/items", async (request, reply) => {
    const { id } = request.params as { id: string };
    const data = AddCheckRunItemSchema.parse(request.body);
    const tenantId = "tenant-1";

    // Verify run exists
    const run = await prisma.checkRun.findUnique({ where: { id, tenantId } });
    if (!run) return reply.status(404).send({ error: "Check run not found" });

    const item = await prisma.$transaction(async (tx) => {
      const newItem = await tx.checkRunItem.create({
        data: {
          checkRunId: id,
          payeeType: data.payeeType,
          payeeId: data.payeeId,
          payeeName: data.payeeName,
          amount: data.amount,
          description: data.description,
          checkNumber: data.checkNumber,
          memo: data.memo,
          sourceType: data.sourceType,
          sourceId: data.sourceId,
          invoiceNumbers: data.invoiceNumbers,
        },
      });

      // Update run totals
      const items = await tx.checkRunItem.findMany({ where: { checkRunId: id } });
      const totalAmount = items.reduce((sum, item) => sum + Number(item.amount), 0);
      
      await tx.checkRun.update({
        where: { id },
        data: { totalItems: items.length, totalAmount },
      });

      return newItem;
    });

    return { data: item };
  });

  fastify.post("/:id/approve", async (request, _reply) => {
    const { id } = request.params as { id: string };
    const tenantId = "tenant-1";

    const run = await prisma.checkRun.update({
      where: { id, tenantId },
      data: {
        status: "approved",
        approvedBy: "user-1",
        approvedAt: new Date(),
      },
    });

    return { data: run };
  });

  fastify.post("/:id/process", async (request, _reply) => {
    const { id } = request.params as { id: string };
    const tenantId = "tenant-1";

    const run = await prisma.$transaction(async (tx) => {
      const updatedRun = await tx.checkRun.update({
        where: { id, tenantId },
        data: {
          status: "processing",
          processedAt: new Date(),
        },
      });

      // Mark items as printed/processed based on method
      await tx.checkRunItem.updateMany({
        where: { checkRunId: id },
        data: {
          status: updatedRun.paymentMethod === "check" ? "printed" : "cleared",
        },
      });

      return updatedRun;
    });

    return { data: run };
  });

  fastify.delete("/:id/items/:itemId", async (request, reply) => {
    const { id, itemId } = request.params as { id: string; itemId: string };
    const tenantId = "tenant-1";

    const run = await prisma.checkRun.findUnique({ where: { id, tenantId } });
    if (!run) return reply.status(404).send({ error: "Check run not found" });

    await prisma.$transaction(async (tx) => {
      await tx.checkRunItem.delete({ where: { id: itemId } });

      const items = await tx.checkRunItem.findMany({ where: { checkRunId: id } });
      const totalAmount = items.reduce((sum, item) => sum + Number(item.amount), 0);
      
      await tx.checkRun.update({
        where: { id },
        data: { totalItems: items.length, totalAmount },
      });
    });

    return { success: true };
  });

  fastify.get("/pending-payables", async (_request, _reply) => {
    const tenantId = "tenant-1";
    
    // In a real app, this would aggregate approved expenses, POs, retainage releases, per diem
    // For demo, we'll fetch approved per diem records that aren't paid
    const pendingPerDiem = await prisma.perDiemRecord.findMany({
      where: { 
        tenantId, 
        status: "approved", 
        checkRunItemId: null 
      },
      include: {
        project: true
      }
    });

    const pendingPayables = pendingPerDiem.map(pd => ({
      sourceType: "per_diem",
      sourceId: pd.id,
      payeeType: "worker",
      payeeId: pd.workerId,
      payeeName: "Worker " + pd.workerId.slice(0, 8),
      amount: Number(pd.totalAmount),
      description: `Per Diem: ${pd.startDate.toISOString().split("T")[0]} to ${pd.endDate.toISOString().split("T")[0]}`,
      dueDate: pd.createdAt,
    }));

    // Optionally fetch approved retainage releases
    const pendingRetainage = await prisma.retainageRelease.findMany({
      where: {
        status: "approved",
        retainageRecord: { tenantId }
      },
      include: { retainageRecord: true }
    });

    const retainagePayables = pendingRetainage.map(rr => ({
      sourceType: "retainage_release",
      sourceId: rr.id,
      payeeType: "subcontractor",
      payeeId: rr.retainageRecord.subcontractorId || "unknown",
      payeeName: "Subcontractor " + (rr.retainageRecord.subcontractorId || "unknown").slice(0, 8),
      amount: Number(rr.releaseAmount),
      description: `Retainage Release for Project ${rr.retainageRecord.projectId.slice(0, 8)}`,
      dueDate: rr.createdAt,
    }));

    return { data: [...pendingPayables, ...retainagePayables] };
  });
};
