import { prisma } from "@pillar/database";

export const getBudgetAnalytics = async (
  projectId: string,
  tenantId: string,
) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
    include: { budgetItems: { where: { deletedAt: null } } },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const budgetItems = project.budgetItems;
  const totalEstimated = budgetItems.reduce(
    (sum, item) => sum + Number(item.estimatedCost),
    0,
  );
  const totalActual = budgetItems.reduce(
    (sum, item) => sum + Number(item.actualCost),
    0,
  );
  const totalVariance = totalEstimated - totalActual;
  const variancePercent =
    totalEstimated > 0
      ? ((totalVariance / totalEstimated) * 100).toFixed(2)
      : 0;

  const byCategory: Record<
    string,
    { estimated: number; actual: number; variance: number; count: number }
  > = {};
  budgetItems.forEach((item) => {
    if (!byCategory[item.category]) {
      byCategory[item.category] = {
        estimated: 0,
        actual: 0,
        variance: 0,
        count: 0,
      };
    }
    byCategory[item.category].estimated += Number(item.estimatedCost);
    byCategory[item.category].actual += Number(item.actualCost);
    byCategory[item.category].variance =
      byCategory[item.category].estimated - byCategory[item.category].actual;
    byCategory[item.category].count += 1;
  });

  const byStatus = {
    pending: budgetItems.filter((i) => i.status === "pending").length,
    approved: budgetItems.filter((i) => i.status === "approved").length,
    paid: budgetItems.filter((i) => i.status === "paid").length,
  };

  const overBudgetItems = budgetItems.filter(
    (item) => Number(item.actualCost) > Number(item.estimatedCost),
  );

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const expenses = await prisma.expense.findMany({
    where: { projectId, tenantId, expenseDate: { gte: thirtyDaysAgo } },
    orderBy: { expenseDate: "asc" },
  });

  const dailySpending: Record<string, number> = {};
  expenses.forEach((exp) => {
    const dateKey = exp.expenseDate.toISOString().split("T")[0];
    // eslint-disable-next-line security/detect-object-injection
    dailySpending[dateKey] = (dailySpending[dateKey] || 0) + Number(exp.amount);
  });

  return {
    data: {
      currency: project.currency,
      summary: {
        totalBudget: Number(project.budget) || totalEstimated,
        totalEstimated,
        totalActual,
        totalVariance,
        variancePercent: Number(variancePercent),
        isOverBudget: totalActual > totalEstimated,
        percentSpent:
          totalEstimated > 0
            ? ((totalActual / totalEstimated) * 100).toFixed(1)
            : 0,
      },
      byCategory,
      byStatus,
      overBudgetItems: overBudgetItems.map((i) => ({
        id: i.id,
        category: i.category,
        description: i.description,
        estimated: Number(i.estimatedCost),
        actual: Number(i.actualCost),
        overBy: Number(i.actualCost) - Number(i.estimatedCost),
      })),
      spendingTrend: Object.entries(dailySpending).map(([date, amount]) => ({
        date,
        amount,
      })),
      itemCount: budgetItems.length,
    },
  };
};

export const getBudgetBurndown = async (
  projectId: string,
  tenantId: string,
) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const budgetItems = await prisma.budgetItem.findMany({
    where: { projectId, tenantId },
  });

  const expenses = await prisma.expense.findMany({
    where: { projectId, tenantId },
  });

  const tasks = await prisma.task.findMany({
    where: { projectId, tenantId },
  });

  const totalBudget = budgetItems.reduce(
    (sum, item) => sum + Number(item.estimatedCost),
    0,
  );

  const totalTasks = tasks.length;

  const start = project.startDate || project.createdAt;
  const end =
    project.estimatedEnd ||
    new Date(start.getTime() + 180 * 24 * 60 * 60 * 1000); // default 6 months if missing

  const periods: Date[] = [];
  let current = new Date(start.getFullYear(), start.getMonth(), 1); // Start of first month
  const endDate = new Date(end.getFullYear(), end.getMonth() + 1, 0); // End of last month

  while (current <= endDate) {
    const periodEnd = new Date(
      current.getFullYear(),
      current.getMonth() + 1,
      0,
    ); // last day of month
    periods.push(periodEnd);
    current = new Date(current.getFullYear(), current.getMonth() + 1, 1);
  }

  // Ensure today's month is included if the project is currently active
  const today = new Date();
  const todayPeriodEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  if (!periods.some((p) => p.getTime() === todayPeriodEnd.getTime())) {
    if (todayPeriodEnd >= periods[0]) {
      // If it hasn't ended yet
      periods.push(todayPeriodEnd);
    }
  }

  // Sort periods to be sure
  periods.sort((a, b) => a.getTime() - b.getTime());

  const totalDays = Math.max(
    1,
    (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
  );

  const data = periods.map((periodEnd) => {
    // PV: Linear distribution
    const elapsedDays = Math.max(
      0,
      (periodEnd.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
    );
    let plannedValue = 0;
    if (elapsedDays >= totalDays) {
      plannedValue = totalBudget;
    } else {
      plannedValue = totalBudget * (elapsedDays / totalDays);
    }

    // AC: Sum of expenses
    const actualCost = expenses
      .filter((e) => e.expenseDate <= periodEnd)
      .reduce((sum, e) => sum + Number(e.amount), 0);

    // EV: Earned Value
    const completedTasksCount = tasks.filter((t) => {
      const completedDate =
        t.completedAt || (t.status === "completed" ? t.updatedAt : null);
      return completedDate && completedDate <= periodEnd;
    }).length;

    const earnedValue =
      totalTasks > 0 ? totalBudget * (completedTasksCount / totalTasks) : 0;

    return {
      date: periodEnd.toISOString().substring(0, 7), // "YYYY-MM"
      plannedValue: Math.round(plannedValue),
      actualCost: Math.round(actualCost),
      earnedValue: Math.round(earnedValue),
    };
  });

  return { data };
};

export const getBudgetItems = async (
  projectId: string,
  tenantId: string,
  query: Record<string, string>,
) => {
  const { category, status } = query;

  const items = await prisma.budgetItem.findMany({
    where: {
      projectId,
      tenantId,
      ...(category && { category }),
      ...(status && { status }),
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return { data: items };
};

export const createBudgetItem = async (params: {
  tenantId: string;
  projectId: string;
  category: string;
  description: string;
  estimatedCost: number | string;
  dueDate?: string;
  [key: string]: unknown;
}) => {
  const { tenantId, projectId, ...body } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const budgetItem = await prisma.budgetItem.create({
    data: {
      ...body,
      tenantId,
      projectId,
      category: params.category,
      description: params.description,
      estimatedCost: Number(params.estimatedCost),
      dueDate: params.dueDate ? new Date(params.dueDate) : undefined,
    },
  });

  return { data: budgetItem };
};

export const updateBudgetItem = async (
  id: string,
  tenantId: string,
  data: {
    dueDate?: string;
    [key: string]: unknown;
  },
) => {
  const result = await prisma.budgetItem.updateMany({
    where: { id, tenantId },
    data: {
      ...data,
      dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
    },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.budgetItem.findFirst({
    where: { id, tenantId },
  });

  return { data: updated };
};

export const updateBudgetThreshold = async (
  id: string,
  tenantId: string,
  alertThreshold: number,
) => {
  const existing = await prisma.budgetItem.findFirst({
    where: { id, tenantId },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.budgetItem.updateMany({
      where: { id, tenantId },
      data: { alertThreshold, alertSent: false },
    });

    // Dynamically import recalculate to avoid circular dependency issues if any
    const { recalculateBudgetItemActualCost } =
      await import("@/modules/budget/services/budget-recalc.service.js");
    await recalculateBudgetItemActualCost(tx, id, tenantId);

    return tx.budgetItem.findFirst({ where: { id, tenantId } });
  });

  return { data: updated };
};

export const deleteBudgetItem = async (id: string, tenantId: string) => {
  const result = await prisma.budgetItem.deleteMany({
    where: { id, tenantId },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};
