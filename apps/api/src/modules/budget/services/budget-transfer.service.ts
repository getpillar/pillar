import { runInTransaction, prisma } from "@pillar/database";
import type { CreateBudgetTransferInput } from "@pillar/shared";
import { generateSequence } from "@/common/utils/sequence.util.js";
import { notifyUsers } from "@/common/integrations/notifications.js";

export const getProjectBudgetTransfers = async (
  projectId: string,
  tenantId: string,
  query: { status?: string },
) => {
  const { status } = query;

  const transfers = await prisma.budgetTransfer.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      ...(status && { status }),
    },
    include: {
      fromBudgetItem: {
        select: {
          id: true,
          category: true,
          description: true,
          estimatedCost: true,
        },
      },
      toBudgetItem: {
        select: {
          id: true,
          category: true,
          description: true,
          estimatedCost: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  const serialized = transfers.map((t) => ({
    ...t,
    amount: Number(t.amount),
    fromBudgetItem: t.fromBudgetItem
      ? {
          ...t.fromBudgetItem,
          estimatedCost: Number(t.fromBudgetItem.estimatedCost),
        }
      : null,
    toBudgetItem: t.toBudgetItem
      ? {
          ...t.toBudgetItem,
          estimatedCost: Number(t.toBudgetItem.estimatedCost),
        }
      : null,
  }));

  return { data: serialized };
};

export const createBudgetTransfer = async (
  params: CreateBudgetTransferInput & {
    tenantId: string;
    userId: string;
  },
) => {
  const {
    tenantId,
    userId,
    projectId,
    fromBudgetItemId,
    toBudgetItemId,
    amount,
    reason,
  } = params;

  if (fromBudgetItemId === toBudgetItemId) {
    return { error: "SAME_LINE_ITEM" };
  }

  const [fromItem, toItem] = await Promise.all([
    prisma.budgetItem.findFirst({
      where: { id: fromBudgetItemId, projectId, tenantId, deletedAt: null },
    }),
    prisma.budgetItem.findFirst({
      where: { id: toBudgetItemId, projectId, tenantId, deletedAt: null },
    }),
  ]);

  if (!fromItem || !toItem) {
    return { error: "BUDGET_ITEM_NOT_FOUND" };
  }

  if (Number(fromItem.estimatedCost) < amount) {
    return { error: "INSUFFICIENT_FUNDS" };
  }

  const transfer = await runInTransaction(async (tx) => {
    const transferNumber = await generateSequence(
      tx,
      projectId,
      "BUDGET_TRANSFER",
      "BT",
      4,
    );

    return tx.budgetTransfer.create({
      data: {
        tenantId,
        projectId,
        transferNumber,
        fromBudgetItemId,
        toBudgetItemId,
        amount,
        reason,
        status: "pending",
        requestedById: userId,
      },
      include: {
        fromBudgetItem: {
          select: { id: true, category: true, description: true },
        },
        toBudgetItem: {
          select: { id: true, category: true, description: true },
        },
      },
    });
  });

  // Notify project managers/admins of pending transfer
  const tenantMemberships = await prisma.tenantMembership.findMany({
    where: { tenantId, role: { in: ["owner", "admin"] } },
    select: { userId: true },
  });
  const adminUserIds = tenantMemberships.map((m) => m.userId);

  if (adminUserIds.length > 0) {
    await notifyUsers(prisma, {
      tenantId,
      actorId: userId,
      userIds: adminUserIds,
      type: "budget_transfer_requested",
      title: `Budget Transfer Requested: ${transfer.transferNumber}`,
      message: `A transfer of $${amount.toLocaleString()} from "${fromItem.description}" to "${toItem.description}" was requested.`,
      link: `/projects/${projectId}/budget`,
      preferenceKey: "notifyBudgetAlerts",
    });
  }

  return {
    data: {
      ...transfer,
      amount: Number(transfer.amount),
    },
  };
};

export const approveBudgetTransfer = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const existing = await prisma.budgetTransfer.findFirst({
    where: { id, tenantId, status: "pending", deletedAt: null },
    include: {
      fromBudgetItem: true,
      toBudgetItem: true,
    },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const transferAmount = Number(existing.amount);

  if (Number(existing.fromBudgetItem.estimatedCost) < transferAmount) {
    return { error: "INSUFFICIENT_FUNDS" };
  }

  try {
    const updated = await runInTransaction(async (tx) => {
      // Re-verify transfer state within transaction
      const transferInTx = await tx.budgetTransfer.findFirst({
        where: { id, tenantId, status: "pending", deletedAt: null },
      });
      if (!transferInTx) {
        throw new Error("NOT_FOUND");
      }

      // Re-check source item inside transaction for race conditions / double spend
      const srcItem = await tx.budgetItem.findFirst({
        where: { id: existing.fromBudgetItemId, tenantId, deletedAt: null },
      });
      if (!srcItem || Number(srcItem.estimatedCost) < transferAmount) {
        throw new Error("INSUFFICIENT_FUNDS");
      }

      const destItem = await tx.budgetItem.findFirst({
        where: { id: existing.toBudgetItemId, tenantId, deletedAt: null },
      });
      if (!destItem) {
        throw new Error("NOT_FOUND");
      }

      // Deduct from source budget item
      await tx.budgetItem.update({
        where: { id: existing.fromBudgetItemId },
        data: {
          estimatedCost: { decrement: transferAmount },
        },
      });

      // Add to destination budget item
      await tx.budgetItem.update({
        where: { id: existing.toBudgetItemId },
        data: {
          estimatedCost: { increment: transferAmount },
        },
      });

      const { recalculateBudgetItemActualCost } =
        await import("@/modules/budget/services/budget-recalc.service.js");
      await recalculateBudgetItemActualCost(
        tx,
        existing.fromBudgetItemId,
        tenantId,
      );
      await recalculateBudgetItemActualCost(
        tx,
        existing.toBudgetItemId,
        tenantId,
      );

      // Mark transfer approved
      return tx.budgetTransfer.update({
        where: { id },
        data: {
          status: "approved",
          approvedById: userId,
          approvedAt: new Date(),
        },
        include: {
          fromBudgetItem: {
            select: {
              id: true,
              category: true,
              description: true,
              estimatedCost: true,
            },
          },
          toBudgetItem: {
            select: {
              id: true,
              category: true,
              description: true,
              estimatedCost: true,
            },
          },
        },
      });
    });

    if (existing.requestedById) {
      await notifyUsers(prisma, {
        tenantId,
        actorId: userId,
        userIds: [existing.requestedById],
        type: "budget_transfer_approved",
        title: `Budget Transfer Approved: ${updated.transferNumber}`,
        message: `Budget Transfer #${updated.transferNumber} ($${transferAmount.toLocaleString()}) was approved.`,
        link: `/projects/${updated.projectId}/budget`,
        preferenceKey: "notifyBudgetAlerts",
      });
    }

    return {
      data: {
        ...updated,
        amount: Number(updated.amount),
      },
    };
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "INSUFFICIENT_FUNDS") {
        return { error: "INSUFFICIENT_FUNDS" };
      }
      if (error.message === "NOT_FOUND") {
        return { error: "NOT_FOUND" };
      }
    }
    throw error;
  }
};

export const rejectBudgetTransfer = async (
  id: string,
  tenantId: string,
  userId: string,
  data: { reason: string },
) => {
  const existing = await prisma.budgetTransfer.findFirst({
    where: { id, tenantId, status: "pending", deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.budgetTransfer.update({
    where: { id },
    data: {
      status: "rejected",
      rejectedById: userId,
      rejectionReason: data.reason,
      rejectedAt: new Date(),
    },
    include: {
      fromBudgetItem: {
        select: { id: true, category: true, description: true },
      },
      toBudgetItem: { select: { id: true, category: true, description: true } },
    },
  });

  if (existing.requestedById) {
    await notifyUsers(prisma, {
      tenantId,
      actorId: userId,
      userIds: [existing.requestedById],
      type: "budget_transfer_rejected",
      title: `Budget Transfer Rejected: ${updated.transferNumber}`,
      message: `Budget Transfer #${updated.transferNumber} was rejected: ${data.reason}`,
      link: `/projects/${updated.projectId}/budget`,
      preferenceKey: "notifyBudgetAlerts",
    });
  }

  return {
    data: {
      ...updated,
      amount: Number(updated.amount),
    },
  };
};
