import { prisma } from "@pillar/database";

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
    where: { projectId, tenantId },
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

  const expense = await prisma.$transaction(async (tx) => {
    const exp = await tx.expense.create({
      data: {
        ...body,
        projectId,
        budgetItemId,
        amount: Number(amount),
        description: params.description,
        category: params.category,
        tenantId,
        createdBy: userId,
        expenseDate: new Date(params.expenseDate),
      },
    });

    if (budgetItemId) {
      await tx.budgetItem.updateMany({
        where: {
          id: budgetItemId,
          tenantId,
          projectId,
        },
        data: { actualCost: { increment: Number(amount) } },
      });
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
    where: { id, tenantId },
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

  const expense = await prisma.$transaction(async (tx) => {
    if (
      existing.budgetItemId &&
      data.amount !== undefined &&
      data.amount !== Number(existing.amount)
    ) {
      await tx.budgetItem.updateMany({
        where: {
          id: existing.budgetItemId,
          tenantId,
          projectId: existing.projectId,
        },
        data: {
          actualCost: {
            increment: Number(data.amount) - Number(existing.amount),
          },
        },
      });
    }

    return tx.expense.update({
      where: { id },
      data: updateData,
    });
  });

  return { data: expense };
};

export const deleteExpense = async (id: string, tenantId: string) => {
  const existing = await prisma.expense.findFirst({
    where: { id, tenantId },
  });
  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  await prisma.$transaction(async (tx) => {
    if (existing.budgetItemId) {
      await tx.budgetItem.updateMany({
        where: {
          id: existing.budgetItemId,
          tenantId,
          projectId: existing.projectId,
        },
        data: { actualCost: { decrement: Number(existing.amount) } },
      });
    }
    await tx.expense.delete({ where: { id } });
  });

  return { data: true };
};

export const approveExpense = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const expense = await prisma.expense.updateMany({
    where: { id, tenantId, status: "pending" },
    data: { status: "approved", approvedBy: userId, approvedAt: new Date() },
  });

  if (expense.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.expense.findFirst({ where: { id } });
  return { data: updated };
};

export const rejectExpense = async (id: string, tenantId: string) => {
  const expense = await prisma.expense.updateMany({
    where: { id, tenantId, status: "pending" },
    data: { status: "rejected" },
  });

  if (expense.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.expense.findFirst({ where: { id } });
  return { data: updated };
};
