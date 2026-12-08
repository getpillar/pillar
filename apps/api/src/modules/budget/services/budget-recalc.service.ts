import type { Prisma, PrismaClient } from "@pillar/database";
import { MoneyDecimal, percentOfMoney, toMoneyNumber } from "@pillar/shared";

export type DbClient = Prisma.TransactionClient | PrismaClient;

/**
 * Recalculates the `committedCost` of a BudgetItem from the single source of truth
 * (active Purchase Orders and contractual commitments).
 *
 * Excludes draft, void, and rejected purchase orders as they do not represent
 * legally binding commitments against the budget line item.
 */
export const recalculateBudgetItemCommittedCost = async (
  tx: DbClient,
  budgetItemId: string,
  tenantId: string,
): Promise<number> => {
  if (!budgetItemId) return 0;

  // 1. Sum all active purchase order commitments tied to this budget item
  const poAgg = tx.purchaseOrder?.aggregate
    ? await tx.purchaseOrder.aggregate({
        where: {
          budgetItemId,
          tenantId,
          deletedAt: null,
          status: { notIn: ["draft", "void", "rejected"] },
        },
        _sum: { totalAmount: true },
      })
    : null;

  const committedCost = toMoneyNumber(poAgg?._sum?.totalAmount, 2);

  // 2. Atomically update the budget item's committed cost
  if (tx.budgetItem?.updateMany) {
    await tx.budgetItem.updateMany({
      where: { id: budgetItemId, tenantId },
      data: { committedCost },
    });
  }

  return committedCost;
};

/**
 * Recalculates the `actualCost`, `revisedCost`, and `committedCost` of a BudgetItem
 * from their respective single sources of truth:
 * - `actualCost`: Active non-rejected Expenses incurred against this line item.
 * - `revisedCost`: `estimatedCost` + approved ChangeOrderItems (approved scope revisions).
 * - `committedCost`: Active PurchaseOrders (excluding draft, void, rejected).
 *
 * Separating approved Change Orders into `revisedCost` prevents double-counting when
 * vendor invoices or expenses are subsequently logged against an approved change order.
 */
export const recalculateBudgetItemActualCost = async (
  tx: DbClient,
  budgetItemId: string,
  tenantId: string,
) => {
  // 1. Sum all active expenses tied to this budget item
  // Exclude rejected expenses as they do not count against actual cost spent
  const expenseAgg = await tx.expense.aggregate({
    where: {
      budgetItemId,
      tenantId,
      deletedAt: null,
      status: { not: "rejected" },
    },
    _sum: { amount: true },
  });

  const expenseTotalDec = MoneyDecimal.from(expenseAgg?._sum?.amount);

  // 2. Sum all approved change order items tied to this budget item (modifies revised budget, NOT actual spent)
  const changeOrderAgg = await tx.changeOrderItem.aggregate({
    where: {
      budgetItemId,
      tenantId,
      deletedAt: null,
      changeOrder: {
        status: "approved",
        deletedAt: null,
      },
    },
    _sum: { totalCost: true },
  });

  const changeOrderTotalDec = MoneyDecimal.from(
    changeOrderAgg?._sum?.totalCost,
  );

  // 3. Sum all active purchase order commitments tied to this budget item
  const poAgg = tx.purchaseOrder?.aggregate
    ? await tx.purchaseOrder.aggregate({
        where: {
          budgetItemId,
          tenantId,
          deletedAt: null,
          status: { notIn: ["draft", "void", "rejected"] },
        },
        _sum: { totalAmount: true },
      })
    : null;

  const committedCost = toMoneyNumber(poAgg?._sum?.totalAmount, 2);

  // 4. Fetch the current budget item state to compute revisedCost and evaluate alert thresholds
  const budgetItem = await tx.budgetItem.findUnique({
    where: { id: budgetItemId },
  });

  if (!budgetItem) return;

  // Construction cost accounting (CSI / AIA):
  // - actualCost tracks strictly incurred expenses (never includes unspent approved CO amounts)
  // - revisedCost reflects original estimatedCost adjusted by approved change orders
  const totalActualCostDec = expenseTotalDec.round(2);
  const revisedCostDec = MoneyDecimal.from(budgetItem.estimatedCost)
    .plus(changeOrderTotalDec)
    .round(2);
  const totalActualCost = totalActualCostDec.toNumber(2);
  const revisedCost = revisedCostDec.toNumber(2);
  let alertSent = budgetItem.alertSent;

  if (budgetItem.alertThreshold) {
    const thresholdLimitDec = percentOfMoney(
      revisedCostDec,
      budgetItem.alertThreshold,
      4,
    );

    if (
      revisedCostDec.isPositive() &&
      totalActualCostDec.gte(thresholdLimitDec)
    ) {
      if (!budgetItem.alertSent) {
        alertSent = true;

        // Notify Project Managers and Admins
        const admins = await tx.tenantMembership.findMany({
          where: {
            tenantId,
            role: { in: ["owner", "admin", "manager"] },
          },
          select: { userId: true },
        });

        const userIds = admins.map((m) => m.userId);

        if (userIds.length > 0) {
          const { notifyUsers } =
            await import("@/common/integrations/notifications.js");

          await notifyUsers(tx, {
            tenantId,
            userIds,
            type: "budget_alert",
            title: "Budget Alert Triggered",
            message: `The budget item "${budgetItem.category}" has reached or exceeded its ${budgetItem.alertThreshold}% threshold.`,
            link: `/projects/${budgetItem.projectId}/budget`,
            priority: "high",
            preferenceKey: "notifyBudgetAlerts",
          });
        }
      }
    } else {
      // If cost drops below threshold, reset the alert so it can fire again later
      alertSent = false;
    }
  }

  // 5. Update the budget item atomically with actualCost, revisedCost, committedCost, and alertSent
  await tx.budgetItem.updateMany({
    where: { id: budgetItemId, tenantId },
    data: {
      actualCost: totalActualCost,
      revisedCost,
      committedCost,
      alertSent,
    },
  });
};
