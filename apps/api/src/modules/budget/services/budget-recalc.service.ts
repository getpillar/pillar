import type { Prisma } from "@pillar/database";

/**
 * Recalculates the `actualCost` of a BudgetItem from the single source of truth
 * (Expenses + ChangeOrderItems).
 *
 * This prevents drift by ensuring every state transition (create/update/delete/approve/reject)
 * accurately updates the top-level budget metric.
 */
export const recalculateBudgetItemActualCost = async (
  tx: Prisma.TransactionClient,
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

  // 3. Update the budget item atomically
  const totalActualCost = expenseTotal + changeOrderTotal;

  await tx.budgetItem.updateMany({
    where: { id: budgetItemId, tenantId },
    data: { actualCost: totalActualCost },
  });
};
