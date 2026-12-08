import {
  runInTransaction,
  prisma,
  type Prisma,
  type PrismaClient,
} from "@pillar/database";
import {
  MoneyDecimal,
  toMoneyNumber,
  type CreateBudgetTransferInput,
} from "@pillar/shared";
import { generateSequence } from "@/common/utils/sequence.util.js";
import { notifyUsers } from "@/common/integrations/notifications.js";

export type DbClient = Prisma.TransactionClient | PrismaClient;

export interface AvailableBudgetItemBalance {
  estimatedCost: number;
  revisedCost: number;
  actualCost: number;
  committedCost: number;
  pendingTransfersOut: number;
  availableBalance: number;
}

/**
 * Calculates the true available line-item balance:
 *   Available = revisedCost - max(actualCost, committedCost) - pendingTransfersOut
 *
 * Accounts for approved change orders (via revisedCost), purchase order commitments,
 * and pending outgoing budget transfers to prevent double-spending and TOCTOU races.
 */
export const calculateAvailableBudgetItemBalance = async (
  tx: DbClient,
  budgetItemId: string,
  tenantId: string,
  excludeTransferId?: string,
): Promise<AvailableBudgetItemBalance | null> => {
  const item = await tx.budgetItem.findFirst({
    where: { id: budgetItemId, tenantId, deletedAt: null },
    select: { estimatedCost: true, revisedCost: true, actualCost: true },
  });

  if (!item) {
    return null;
  }

  // 1. Sum all active purchase order commitments tied to this line item
  const poAgg = tx.purchaseOrder?.aggregate
    ? await tx.purchaseOrder.aggregate({
        where: {
          budgetItemId,
          tenantId,
          deletedAt: null,
          status: { notIn: ["draft", "void"] },
        },
        _sum: { totalAmount: true },
      })
    : { _sum: { totalAmount: null } };

  // 2. Sum all pending outgoing transfers from this line item (excluding specified transfer if approving)
  const transferAgg = tx.budgetTransfer?.aggregate
    ? await tx.budgetTransfer.aggregate({
        where: {
          fromBudgetItemId: budgetItemId,
          tenantId,
          deletedAt: null,
          status: "pending",
          ...(excludeTransferId && { id: { not: excludeTransferId } }),
        },
        _sum: { amount: true },
      })
    : { _sum: { amount: null } };

  const estimatedCostDec = MoneyDecimal.from(item.estimatedCost);
  const revisedCostDec =
    item.revisedCost !== undefined && item.revisedCost !== null
      ? MoneyDecimal.from(item.revisedCost)
      : estimatedCostDec;
  const actualCostDec = MoneyDecimal.from(item.actualCost);
  const committedCostDec = MoneyDecimal.from(poAgg._sum.totalAmount);
  const pendingTransfersOutDec = MoneyDecimal.from(transferAgg._sum.amount);

  const maxCommittedOrActualDec = MoneyDecimal.max(
    actualCostDec,
    committedCostDec,
  );
  const availableBalanceDec = revisedCostDec
    .minus(maxCommittedOrActualDec)
    .minus(pendingTransfersOutDec);

  return {
    estimatedCost: estimatedCostDec.toNumber(2),
    revisedCost: revisedCostDec.toNumber(2),
    actualCost: actualCostDec.toNumber(2),
    committedCost: committedCostDec.toNumber(2),
    pendingTransfersOut: pendingTransfersOutDec.toNumber(2),
    availableBalance: availableBalanceDec.toNumber(2),
  };
};

export const getProjectBudgetTransfers = async (
  projectId: string,
  tenantId: string,
  query: { status?: string; page?: number; limit?: number } = {},
) => {
  const { status, page = 1, limit = 20 } = query;
  const skip = (page - 1) * limit;

  const where = {
    projectId,
    tenantId,
    deletedAt: null,
    ...(status && { status }),
  };

  const [transfers, total] = await Promise.all([
    prisma.budgetTransfer.findMany({
      where,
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
      skip,
      take: limit,
    }),
    prisma.budgetTransfer.count({ where }),
  ]);

  const serialized = transfers.map((t) => ({
    ...t,
    amount: toMoneyNumber(t.amount, 2),
    fromBudgetItem: t.fromBudgetItem
      ? {
          ...t.fromBudgetItem,
          estimatedCost: toMoneyNumber(t.fromBudgetItem.estimatedCost, 2),
        }
      : null,
    toBudgetItem: t.toBudgetItem
      ? {
          ...t.toBudgetItem,
          estimatedCost: toMoneyNumber(t.toBudgetItem.estimatedCost, 2),
        }
      : null,
  }));

  return {
    data: serialized,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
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

  // Pre-validate line items existence before opening a transaction
  const [fromItemPre, toItemPre] = await Promise.all([
    prisma.budgetItem.findFirst({
      where: { id: fromBudgetItemId, projectId, tenantId, deletedAt: null },
    }),
    prisma.budgetItem.findFirst({
      where: { id: toBudgetItemId, projectId, tenantId, deletedAt: null },
    }),
  ]);

  if (!fromItemPre || !toItemPre) {
    return { error: "BUDGET_ITEM_NOT_FOUND" };
  }

  if (MoneyDecimal.from(fromItemPre.estimatedCost).lt(amount)) {
    return { error: "INSUFFICIENT_FUNDS" };
  }

  try {
    const transfer = await runInTransaction(async (tx) => {
      // Re-verify line items inside transaction to protect against concurrent deletion
      const [fromItem, toItem] = await Promise.all([
        tx.budgetItem.findFirst({
          where: { id: fromBudgetItemId, projectId, tenantId, deletedAt: null },
        }),
        tx.budgetItem.findFirst({
          where: { id: toBudgetItemId, projectId, tenantId, deletedAt: null },
        }),
      ]);

      if (!fromItem || !toItem) {
        throw new Error("BUDGET_ITEM_NOT_FOUND");
      }

      // Check available line-item balance atomically inside transaction to prevent TOCTOU races
      const balance = await calculateAvailableBudgetItemBalance(
        tx,
        fromBudgetItemId,
        tenantId,
      );

      if (!balance || MoneyDecimal.from(balance.availableBalance).lt(amount)) {
        throw new Error("INSUFFICIENT_FUNDS");
      }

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
        message: `A transfer of $${amount.toLocaleString()} from "${fromItemPre.description}" to "${toItemPre.description}" was requested.`,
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
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "BUDGET_ITEM_NOT_FOUND") {
        return { error: "BUDGET_ITEM_NOT_FOUND" };
      }
      if (error.message === "INSUFFICIENT_FUNDS") {
        return { error: "INSUFFICIENT_FUNDS" };
      }
    }
    throw error;
  }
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

  const transferAmountDec = MoneyDecimal.from(existing.amount);
  const transferAmount = transferAmountDec.toNumber(2);
  const effectiveSourceBudgetDec =
    existing.fromBudgetItem.revisedCost !== undefined &&
    existing.fromBudgetItem.revisedCost !== null
      ? MoneyDecimal.from(existing.fromBudgetItem.revisedCost)
      : MoneyDecimal.from(existing.fromBudgetItem.estimatedCost);

  if (effectiveSourceBudgetDec.lt(transferAmountDec)) {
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

      // Re-check available line-item balance atomically inside transaction to prevent double spend
      const balance = await calculateAvailableBudgetItemBalance(
        tx,
        existing.fromBudgetItemId,
        tenantId,
        id, // Exclude this transfer itself from pendingTransfersOut
      );

      if (
        !balance ||
        MoneyDecimal.from(balance.availableBalance).lt(transferAmountDec)
      ) {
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
