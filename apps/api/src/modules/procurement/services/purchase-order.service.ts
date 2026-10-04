import { runInTransaction, prisma } from "@pillar/database";
import type { CreatePurchaseOrderItemInput } from "@pillar/shared";
import { generateSequence } from "@/common/utils/sequence.util.js";
import { reportsQueue } from "@/common/queues.js";
import { ledgerService } from "@/modules/finance/services/ledger.service.js";
import { recalculateBudgetItemCommittedCost } from "@/modules/budget/services/budget-recalc.service.js";

export const getPurchaseOrders = async (
  projectId: string,
  tenantId: string,
  query: { status?: string },
) => {
  const { status } = query;

  const where: Record<string, unknown> = {
    tenantId,
    projectId,
    deletedAt: null,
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
    take: 50,
  });

  return { data: purchaseOrders };
};

export const getPurchaseOrderById = async (id: string, tenantId: string) => {
  const purchaseOrder = await prisma.purchaseOrder.findFirst({
    where: {
      id,
      tenantId,
      deletedAt: null,
    },
    include: {
      items: {
        orderBy: { sortOrder: "asc" },
        where: { deletedAt: null },
      },
      statusHistory: {
        orderBy: { createdAt: "desc" },
        where: { deletedAt: null },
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
    return { error: "NOT_FOUND" };
  }

  return { data: purchaseOrder };
};

export const createPurchaseOrder = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  items?: CreatePurchaseOrderItemInput[];
  [key: string]: unknown;
}) => {
  const { tenantId, userId, items, ...data } = params;

  let subtotal = 0;
  if (items && items.length > 0) {
    subtotal = items.reduce(
      (acc, item) => acc + item.quantity * item.unitCost,
      0,
    );
  }

  const taxAmount = subtotal * Number(data.taxRate ?? 0);
  const totalAmount = subtotal + taxAmount + Number(data.shippingCost ?? 0);

  const purchaseOrder = await runInTransaction(async (tx) => {
    const poNumber = await generateSequence(tx, data.projectId, "PO", "PO", 3);

    const po = await tx.purchaseOrder.create({
      data: {
        ...data,
        title: String(data.title),
        poNumber,
        tenantId,
        requestedBy: userId,
        status: "draft",
        subtotal,
        taxAmount,
        totalAmount,
        items: items
          ? {
              create: items.map((item) => ({
                ...item,
                tenantId,
                totalCost: item.quantity * item.unitCost,
              })),
            }
          : undefined,
      },
      include: {
        items: { where: { deletedAt: null } },
      },
    });

    await tx.purchaseOrderStatusHistory.create({
      data: {
        purchaseOrderId: po.id,
        fromStatus: "",
        toStatus: "draft",
        changedBy: userId,
        notes: "Initial draft created",
      },
    });

    if (po.budgetItemId) {
      await recalculateBudgetItemCommittedCost(tx, po.budgetItemId, tenantId);
    }

    return po;
  });

  return { data: purchaseOrder };
};

export const updatePurchaseOrder = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const existing = await prisma.purchaseOrder.findUnique({
    where: { id, tenantId },
    include: { items: { where: { deletedAt: null } } },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const subtotal = existing.subtotal;
  const taxRate = data.taxRate !== undefined ? data.taxRate : existing.taxRate;
  const shippingCost =
    data.shippingCost !== undefined ? data.shippingCost : existing.shippingCost;

  const taxAmount = Number(subtotal) * Number(taxRate);
  const totalAmount = Number(subtotal) + taxAmount + Number(shippingCost);

  const updated = await runInTransaction(async (tx) => {
    const res = await tx.purchaseOrder.update({
      where: { id },
      data: {
        ...data,
        taxAmount,
        totalAmount,
      },
    });

    const oldBudgetItemId = existing.budgetItemId;
    const newBudgetItemId = (
      data.budgetItemId !== undefined
        ? data.budgetItemId
        : existing.budgetItemId
    ) as string | null;

    if (oldBudgetItemId && oldBudgetItemId !== newBudgetItemId) {
      await recalculateBudgetItemCommittedCost(tx, oldBudgetItemId, tenantId);
    }
    if (newBudgetItemId) {
      await recalculateBudgetItemCommittedCost(tx, newBudgetItemId, tenantId);
    }

    return res;
  });

  return { data: updated };
};

export const deletePurchaseOrder = async (id: string, tenantId: string) => {
  const existing = await prisma.purchaseOrder.findUnique({
    where: { id, tenantId },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  if (existing.status !== "draft") {
    return { error: "BAD_REQUEST" };
  }

  const result = await runInTransaction(async (tx) => {
    const res = await tx.purchaseOrder.deleteMany({
      where: { id, tenantId },
    });

    if (existing.budgetItemId) {
      await recalculateBudgetItemCommittedCost(
        tx,
        existing.budgetItemId,
        tenantId,
      );
    }

    return res;
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const addPurchaseOrderItem = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const existing = await prisma.purchaseOrder.findUnique({
    where: { id, tenantId },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const totalCost = Number(data.quantity) * Number(data.unitCost);

  const result = await runInTransaction(async (tx) => {
    const item = await tx.purchaseOrderItem.create({
      data: {
        ...data,
        tenantId,
        description: String(data.description),
        category: String(data.category),
        quantity: Number(data.quantity),
        unit: String(data.unit),
        unitCost: Number(data.unitCost),
        purchaseOrderId: id,
        totalCost,
      },
    });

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

    if (existing.budgetItemId) {
      await recalculateBudgetItemCommittedCost(
        tx,
        existing.budgetItemId,
        tenantId,
      );
    }

    return item;
  });

  return { data: result };
};

export const updatePurchaseOrderItem = async (
  id: string,
  itemId: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const po = await prisma.purchaseOrder.findUnique({
    where: { id, tenantId },
  });

  if (!po) {
    return { error: "NOT_FOUND" };
  }

  const existingItem = await prisma.purchaseOrderItem.findUnique({
    where: { id: itemId, purchaseOrderId: id },
  });

  if (!existingItem) {
    return { error: "ITEM_NOT_FOUND" };
  }

  const result = await runInTransaction(async (tx) => {
    const quantity =
      data.quantity !== undefined
        ? Number(data.quantity)
        : Number(existingItem.quantity || 0);
    const unitCost =
      data.unitCost !== undefined
        ? Number(data.unitCost)
        : Number(existingItem.unitCost || 0);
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

      if (po.budgetItemId) {
        await recalculateBudgetItemCommittedCost(tx, po.budgetItemId, tenantId);
      }
    }

    return item;
  });

  return { data: result };
};

export const deletePurchaseOrderItem = async (
  id: string,
  itemId: string,
  tenantId: string,
) => {
  const po = await prisma.purchaseOrder.findUnique({
    where: { id, tenantId },
  });

  if (!po) {
    return { error: "NOT_FOUND" };
  }

  const existingItem = await prisma.purchaseOrderItem.findUnique({
    where: { id: itemId, purchaseOrderId: id },
  });

  if (!existingItem) {
    return { error: "ITEM_NOT_FOUND" };
  }

  await runInTransaction(async (tx) => {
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

    if (po.budgetItemId) {
      await recalculateBudgetItemCommittedCost(tx, po.budgetItemId, tenantId);
    }
  });

  return { data: true };
};

export const changePurchaseOrderStatus = async (
  id: string,
  tenantId: string,
  userId: string,
  data: { status: string; notes?: string },
) => {
  const { status, notes } = data;

  const po = await prisma.purchaseOrder.findUnique({
    where: { id, tenantId },
  });

  if (!po) {
    return { error: "NOT_FOUND" };
  }

  if (po.status === status) {
    return { data: po };
  }

  const updateData: Record<string, unknown> = { status };

  if (status === "approved") {
    updateData.approvedById = userId;
    updateData.approvedAt = new Date();
  } else if (status === "sent" && !po.orderDate) {
    updateData.orderDate = new Date();
  }

  const jobsToEnqueue: Array<{
    tenantId: string;
    projectId: string;
    waiverId: string;
    type: "CONDITIONAL";
    amount: number;
  }> = [];

  const updated = await runInTransaction(async (tx) => {
    await tx.purchaseOrder.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: updateData,
    });

    const result = await tx.purchaseOrder.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    if (!result) {
      throw new Error("NOT_FOUND");
    }

    await tx.purchaseOrderStatusHistory.create({
      data: {
        purchaseOrderId: id,
        fromStatus: po.status,
        toStatus: status,
        changedBy: userId,
        notes,
      },
    });

    if (status === "approved" && po.status !== "approved") {
      await ledgerService.recordEntry(
        {
          tenantId,
          projectId: po.projectId,
          amount: Number(updateData.totalAmount || po.totalAmount),
          entryType: "DEBIT",
          sourceCategory: "PURCHASE_ORDER",
          sourceId: po.id,
          description: `Purchase Order ${po.poNumber} approved`,
          recordedBy: userId,
        },
        tx,
      );

      const retainageRate = Number(
        (po as Record<string, unknown>).retainagePercent || 10,
      );
      const gross = Number(updateData.totalAmount || po.totalAmount);
      const retained = Number((gross * (retainageRate / 100)).toFixed(2));

      if (retained > 0) {
        await tx.retainageRecord.create({
          data: {
            tenantId,
            projectId: po.projectId,
            vendorId: po.vendorId || undefined,
            retainagePercent: retainageRate,
            grossAmount: gross,
            retainedAmount: retained,
            balanceHeld: retained,
            releasedAmount: 0,
            periodFrom: po.orderDate || new Date(),
            periodTo: po.expectedDelivery || new Date(),
            status: "held",
            createdBy: userId,
            notes: `Auto-created from PO ${po.poNumber} approval`,
          },
        });
      }

      const waiver = await tx.lienWaiver.create({
        data: {
          tenantId,
          projectId: po.projectId,
          vendorId: po.vendorId,
          type: "CONDITIONAL",
          amount: Number(result.totalAmount),
          status: "DRAFT",
        },
      });

      jobsToEnqueue.push({
        tenantId,
        projectId: po.projectId,
        waiverId: waiver.id,
        type: "CONDITIONAL",
        amount: Number(result.totalAmount),
      });
    }

    if (result.budgetItemId) {
      await recalculateBudgetItemCommittedCost(
        tx,
        result.budgetItemId,
        tenantId,
      );
    }

    return result;
  });

  if (jobsToEnqueue.length > 0) {
    await Promise.all(
      jobsToEnqueue.map((job) => reportsQueue.add("generate-lien-waiver", job)),
    );
  }

  return { data: updated };
};

export const receivePurchaseOrderItems = async (
  id: string,
  tenantId: string,
  userId: string,
  items: Array<{ itemId: string; quantityReceived: number; notes?: string }>,
) => {
  const po = await prisma.purchaseOrder.findUnique({
    where: { id, tenantId },
    include: { items: { where: { deletedAt: null } } },
  });

  if (!po) {
    return { error: "NOT_FOUND" };
  }

  if (!["sent", "partially_received"].includes(po.status)) {
    return { error: "BAD_REQUEST" };
  }

  const result = await runInTransaction(async (tx) => {
    let allReceived = true;
    let anyReceived = false;

    for (const itemUpdate of items) {
      const item = po.items.find((i) => i.id === itemUpdate.itemId);
      if (!item) continue;

      const newQtyReceived =
        Number(item.quantityReceived) + itemUpdate.quantityReceived;

      await tx.purchaseOrderItem.update({
        where: { id: item.id },
        data: {
          quantityReceived: newQtyReceived,
          receivedAt: new Date(),
          notes: itemUpdate.notes
            ? `${item.notes ? item.notes + "\n" : ""}${
                new Date().toISOString().split("T")[0]
              }: ${itemUpdate.notes}`
            : undefined,
        },
      });

      if (newQtyReceived >= Number(item.quantity)) {
        // fully received
      } else {
        allReceived = false;
      }

      if (newQtyReceived > 0) {
        anyReceived = true;
      }
    }

    for (const item of po.items) {
      const update = items.find((i) => i.itemId === item.id);
      const qtyReceived = update
        ? Number(item.quantityReceived) + update.quantityReceived
        : Number(item.quantityReceived);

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
          changedBy: userId,
          notes: "Status updated automatically upon receiving items",
        },
      });

      if (po.budgetItemId) {
        await recalculateBudgetItemCommittedCost(tx, po.budgetItemId, tenantId);
      }
    }

    return tx.purchaseOrder.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        items: { where: { deletedAt: null } },
        statusHistory: {
          orderBy: { createdAt: "desc" },
          where: { deletedAt: null },
        },
      },
    });
  });

  return { data: result };
};
