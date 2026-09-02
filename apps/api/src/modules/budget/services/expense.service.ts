import { runInTransaction, prisma } from "@pillar/database";
import { recalculateBudgetItemActualCost } from "@/modules/budget/services/budget-recalc.service.js";

export const getExpenses = async (
  projectId: string,
  tenantId: string,
  query: {
    category?: string;
    status?: string;
    startDate?: string;
    endDate?: string;
    page: number;
    limit: number;
  },
) => {
  const { category, status, startDate, endDate, page, limit } = query;

  const where = {
    projectId,
    tenantId,
    deletedAt: null,
    ...(category && { category }),
    ...(status && { status }),
    ...(startDate &&
      endDate && {
        expenseDate: { gte: new Date(startDate), lte: new Date(endDate) },
      }),
  };

  const [expenses, total] = await Promise.all([
    prisma.expense.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { expenseDate: "desc" },
      include: {
        budgetItem: { select: { category: true, description: true } },
        creator: { select: { name: true } },
      },
    }),
    prisma.expense.count({ where }),
  ]);

  const totals = await prisma.expense.aggregate({
    where: { projectId, tenantId, deletedAt: null },
    _sum: { amount: true },
    _count: true,
  });

  return {
    data: {
      items: expenses,
      totals: {
        totalAmount: Number(totals._sum.amount) || 0,
        count: totals._count,
      },
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
  };
};

export const createExpense = async (params: {
  tenantId: string;
  userId: string;
  projectId: string;
  budgetItemId?: string;
  amount: number | string;
  description: string;
  category: string;
  expenseDate: string;
  [key: string]: unknown;
}) => {
  const { tenantId, userId, projectId, budgetItemId, amount, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  if (budgetItemId) {
    const budgetItem = await prisma.budgetItem.findFirst({
      where: {
        id: budgetItemId,
        tenantId,
        projectId,
      },
    });

    if (!budgetItem) {
      return { error: "INVALID_BUDGET_ITEM" };
    }
  }

  const expense = await runInTransaction(async (tx) => {
    const exp = await tx.expense.create({
      data: {
        ...body,
        projectId,
        budgetItemId,
        amount: Number(amount),
        description: params.description,
        category: params.category,
        currency: project.currency,
        tenantId,
        createdBy: userId,
        expenseDate: new Date(params.expenseDate),
      },
    });

    if (budgetItemId) {
      await recalculateBudgetItemActualCost(tx, budgetItemId, tenantId);
    }

    return exp;
  });

  return { data: expense };
};

export const updateExpense = async (
  id: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  const existing = await prisma.expense.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const rawData = data as Record<string, unknown>;
  const updateData: Record<string, unknown> = Object.fromEntries(
    Object.entries(rawData).filter(
      ([k]) => k !== "status" && k !== "approvedBy" && k !== "approvedAt",
    ),
  );

  if (updateData.amount !== undefined) {
    updateData.amount = Number(updateData.amount);
  }
  if (
    updateData.expenseDate !== undefined &&
    typeof updateData.expenseDate === "string"
  ) {
    updateData.expenseDate = new Date(updateData.expenseDate);
  }

  const expense = await runInTransaction(async (tx) => {
    await tx.expense.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: updateData,
    });

    const updatedExp = await tx.expense.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    if (existing.budgetItemId) {
      await recalculateBudgetItemActualCost(
        tx,
        existing.budgetItemId,
        tenantId,
      );
    }
    // If the budgetItemId changed, recalculate the new one too
    if (data.budgetItemId && data.budgetItemId !== existing.budgetItemId) {
      await recalculateBudgetItemActualCost(
        tx,
        data.budgetItemId as string,
        tenantId,
      );
    }

    return updatedExp;
  });

  return { data: expense };
};

export const deleteExpense = async (id: string, tenantId: string) => {
  const existing = await prisma.expense.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  await runInTransaction(async (tx) => {
    await tx.expense.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (existing.budgetItemId) {
      await recalculateBudgetItemActualCost(
        tx,
        existing.budgetItemId,
        tenantId,
      );
    }
  });

  return { data: true };
};

export const approveExpense = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const expense = await runInTransaction(async (tx) => {
    const updated = await tx.expense.updateMany({
      where: { id, tenantId, status: "pending", deletedAt: null },
      data: { status: "approved", approvedBy: userId, approvedAt: new Date() },
    });

    if (updated.count > 0) {
      const exp = await tx.expense.findFirst({
        where: { id, tenantId, deletedAt: null },
      });
      if (exp?.budgetItemId) {
        await recalculateBudgetItemActualCost(tx, exp.budgetItemId, tenantId);
      }
    }
    return updated;
  });

  if (expense.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.expense.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  return { data: updated };
};

export const rejectExpense = async (id: string, tenantId: string) => {
  const expense = await runInTransaction(async (tx) => {
    const updated = await tx.expense.updateMany({
      where: { id, tenantId, status: "pending", deletedAt: null },
      data: { status: "rejected" },
    });

    if (updated.count > 0) {
      const exp = await tx.expense.findFirst({
        where: { id, tenantId, deletedAt: null },
      });
      if (exp?.budgetItemId) {
        await recalculateBudgetItemActualCost(tx, exp.budgetItemId, tenantId);
      }
    }
    return updated;
  });

  if (expense.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.expense.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  return { data: updated };
};
