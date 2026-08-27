import type { Prisma, PrismaClient } from "@pillar/database";

export type DbClient = Prisma.TransactionClient | PrismaClient;

/**
 * Recalculates the `actualCost` of a BudgetItem from the single source of truth
 * (Expenses + ChangeOrderItems).
 *
 * This prevents drift by ensuring every state transition (create/update/delete/approve/reject)
 * accurately updates the top-level budget metric.
 */
export const recalculateBudgetItemActualCost = async (
  tx: DbClient,
  budgetItemId: string,
  tenantId: string,
) => {
  // 1. Sum all active expenses tied to this budget item
  // Exclude rejected expenses as they do not count against the budget
  const expenseAgg = await tx.expense.aggregate({
    where: {
      budgetItemId,
      tenantId,
      deletedAt: null,
      status: { not: "rejected" },
    },
    _sum: { amount: true },
  });

  const expenseTotal = Number(expenseAgg._sum.amount) || 0;

  // 2. Sum all approved change order items tied to this budget item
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

  const changeOrderTotal = Number(changeOrderAgg._sum.totalCost) || 0;

  // 3. Fetch the current budget item state to check thresholds
  const budgetItem = await tx.budgetItem.findUnique({
    where: { id: budgetItemId },
  });

  if (!budgetItem) return;

  const totalActualCost = expenseTotal + changeOrderTotal;
  let alertSent = budgetItem.alertSent;

  if (budgetItem.alertThreshold) {
    const thresholdLimit =
      Number(budgetItem.estimatedCost) *
      (Number(budgetItem.alertThreshold) / 100);

    if (totalActualCost >= thresholdLimit) {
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

  // 4. Update the budget item atomically
  await tx.budgetItem.updateMany({
    where: { id: budgetItemId, tenantId },
    data: { actualCost: totalActualCost, alertSent },
  });
};
