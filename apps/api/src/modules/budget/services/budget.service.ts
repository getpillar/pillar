import { runInTransaction, prisma } from "@pillar/database";
import {
  MoneyDecimal,
  sumMoney,
  toMoneyNumber,
  type DecimalInput,
} from "@pillar/shared";
import { cacheService } from "@/plugins/cache.plugin.js";
import { calculateBudgetBurndown } from "@/modules/budget/domain/burndown.rules.js";

const getEffectiveBudget = (item: {
  estimatedCost: DecimalInput;
  revisedCost?: DecimalInput;
}): MoneyDecimal =>
  item.revisedCost !== undefined && item.revisedCost !== null
    ? MoneyDecimal.from(item.revisedCost)
    : MoneyDecimal.from(item.estimatedCost);

const toDecimalInput = (value: unknown): DecimalInput => {
  if (
    value === null ||
    value === undefined ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "bigint" ||
    value instanceof MoneyDecimal
  ) {
    return value;
  }
  if (typeof value === "object") {
    return value as {
      toNumber?: () => number;
      toFixed?: (dp?: number) => string;
      toString(): string;
    };
  }
  return String(value);
};

export interface BudgetAnalyticsData {
  currency: string;
  summary: {
    totalBudget: number;
    totalEstimated: number;
    totalRevised: number;
    totalActual: number;
    totalVariance: number;
    variancePercent: number;
    isOverBudget: boolean;
    percentSpent: string | number;
  };
  byCategory: Record<
    string,
    {
      estimated: number;
      revised: number;
      actual: number;
      variance: number;
      count: number;
    }
  >;
  byStatus: { pending: number; approved: number; paid: number };
  overBudgetItems: Array<{
    id: string;
    category: string;
    description: string;
    estimated: number;
    revised: number;
    actual: number;
    overBy: number;
  }>;
  spendingTrend: Array<{ date: string; amount: number }>;
  itemCount: number;
}

export const getBudgetAnalytics = async (
  projectId: string,
  tenantId: string,
): Promise<{ data?: BudgetAnalyticsData; error?: string }> => {
  const cacheKey = `analytics:${tenantId}:${projectId}:budget`;
  const cached = await cacheService.get<BudgetAnalyticsData>(cacheKey);
  if (cached) {
    return { data: cached };
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
    include: { budgetItems: { where: { deletedAt: null } } },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const budgetItems = project.budgetItems;
  const totalEstimatedDec = sumMoney(
    budgetItems.map((item) => item.estimatedCost),
  );
  const totalRevisedDec = sumMoney(
    budgetItems.map((item) => getEffectiveBudget(item)),
  );
  const totalActualDec = sumMoney(budgetItems.map((item) => item.actualCost));
  const totalVarianceDec = totalRevisedDec.minus(totalActualDec);

  const totalEstimated = totalEstimatedDec.toNumber(2);
  const totalRevised = totalRevisedDec.toNumber(2);
  const totalActual = totalActualDec.toNumber(2);
  const totalVariance = totalVarianceDec.toNumber(2);
  const variancePercent = totalRevisedDec.isPositive()
    ? totalVarianceDec.div(totalRevisedDec, 6).times(100).toNumber(2)
    : 0;

  const categoryTotalsMap = new Map<
    string,
    {
      estimated: MoneyDecimal;
      revised: MoneyDecimal;
      actual: MoneyDecimal;
      count: number;
    }
  >();
  budgetItems.forEach((item) => {
    const existingCat = categoryTotalsMap.get(item.category) ?? {
      estimated: MoneyDecimal.zero(),
      revised: MoneyDecimal.zero(),
      actual: MoneyDecimal.zero(),
      count: 0,
    };
    categoryTotalsMap.set(item.category, {
      estimated: existingCat.estimated.plus(item.estimatedCost),
      revised: existingCat.revised.plus(getEffectiveBudget(item)),
      actual: existingCat.actual.plus(item.actualCost),
      count: existingCat.count + 1,
    });
  });

  const byCategory: Record<
    string,
    {
      estimated: number;
      revised: number;
      actual: number;
      variance: number;
      count: number;
    }
  > = Object.fromEntries(
    Array.from(categoryTotalsMap.entries()).map(([category, cat]) => [
      category,
      {
        estimated: cat.estimated.toNumber(2),
        revised: cat.revised.toNumber(2),
        actual: cat.actual.toNumber(2),
        variance: cat.revised.minus(cat.actual).toNumber(2),
        count: cat.count,
      },
    ]),
  );

  const byStatus = {
    pending: budgetItems.filter((i) => i.status === "pending").length,
    approved: budgetItems.filter((i) => i.status === "approved").length,
    paid: budgetItems.filter((i) => i.status === "paid").length,
  };

  const overBudgetItems = budgetItems.filter((item) =>
    MoneyDecimal.from(item.actualCost).gt(getEffectiveBudget(item)),
  );

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const expenses = await prisma.expense.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      expenseDate: { gte: thirtyDaysAgo },
    },
    orderBy: { expenseDate: "asc" },
  });

  const dailySpendingMap = new Map<string, MoneyDecimal>();
  expenses.forEach((exp) => {
    const dateKey = exp.expenseDate.toISOString().split("T")[0] ?? "";
    const prev = dailySpendingMap.get(dateKey) ?? MoneyDecimal.zero();
    dailySpendingMap.set(dateKey, prev.plus(exp.amount));
  });

  const projectBudgetDec = MoneyDecimal.from(project.budget);
  const resultData = {
    currency: project.currency,
    summary: {
      totalBudget: projectBudgetDec.isZero()
        ? totalRevised
        : projectBudgetDec.toNumber(2),
      totalEstimated,
      totalRevised,
      totalActual,
      totalVariance,
      variancePercent,
      isOverBudget: totalActualDec.gt(totalRevisedDec),
      percentSpent: totalRevisedDec.isPositive()
        ? totalActualDec.div(totalRevisedDec, 6).times(100).toFixed(1)
        : 0,
    },
    byCategory,
    byStatus,
    overBudgetItems: overBudgetItems.map((i) => {
      const revisedDec = getEffectiveBudget(i);
      const actualDec = MoneyDecimal.from(i.actualCost);
      return {
        id: i.id,
        category: i.category,
        description: i.description,
        estimated: toMoneyNumber(i.estimatedCost, 2),
        revised: revisedDec.toNumber(2),
        actual: actualDec.toNumber(2),
        overBy: actualDec.minus(revisedDec).toNumber(2),
      };
    }),
    spendingTrend: Array.from(dailySpendingMap.entries()).map(
      ([date, amount]) => ({
        date,
        amount: amount.toNumber(2),
      }),
    ),
    itemCount: budgetItems.length,
  };

  await cacheService.set(cacheKey, resultData, 300);

  return {
    data: resultData,
  };
};

export const getBudgetBurndown = async (
  projectId: string,
  tenantId: string,
) => {
  const cacheKey = `analytics:${tenantId}:${projectId}:burndown`;
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return { data: cached };
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const budgetItems = await prisma.budgetItem.findMany({
    where: { projectId, tenantId, deletedAt: null },
  });

  const expenses = await prisma.expense.findMany({
    where: { projectId, tenantId, deletedAt: null },
  });

  const tasks = await prisma.task.findMany({
    where: { projectId, tenantId, deletedAt: null },
  });

  const inputs = {
    project,
    budgetItems: budgetItems.map((i) => ({
      estimatedCost: getEffectiveBudget(i).toNumber(2),
    })),
    expenses: expenses.map((e) => ({
      expenseDate: e.expenseDate,
      amount: toMoneyNumber(e.amount, 2),
    })),
    tasks,
  };

  const data = calculateBudgetBurndown(inputs);

  await cacheService.set(cacheKey, data, 300);

  return { data };
};

export interface BudgetSummaryData {
  currency: string;
  totalBudget: number;
  totalEstimated: number;
  totalRevised: number;
  totalActual: number;
  totalVariance: number;
  variancePercent: number;
  isOverBudget: boolean;
  percentSpent: string | number;
  itemCount: number;
}

export const getBudgetSummary = async (
  projectId: string,
  tenantId: string,
): Promise<{ data?: BudgetSummaryData; error?: string }> => {
  const cacheKey = `analytics:${tenantId}:${projectId}:budget:summary`;
  const cached = await cacheService.get<BudgetSummaryData>(cacheKey);
  if (cached) {
    return { data: cached };
  }

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    include: {
      budgetItems: {
        where: { deletedAt: null },
        select: {
          estimatedCost: true,
          revisedCost: true,
          actualCost: true,
        },
      },
    },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const budgetItems = project.budgetItems;
  const totalEstimatedDec = sumMoney(
    budgetItems.map((item) => item.estimatedCost),
  );
  const totalRevisedDec = sumMoney(
    budgetItems.map((item) => getEffectiveBudget(item)),
  );
  const totalActualDec = sumMoney(budgetItems.map((item) => item.actualCost));
  const totalVarianceDec = totalRevisedDec.minus(totalActualDec);

  const totalEstimated = totalEstimatedDec.toNumber(2);
  const totalRevised = totalRevisedDec.toNumber(2);
  const totalActual = totalActualDec.toNumber(2);
  const totalVariance = totalVarianceDec.toNumber(2);
  const variancePercent = totalRevisedDec.isPositive()
    ? totalVarianceDec.div(totalRevisedDec, 6).times(100).toNumber(2)
    : 0;
  const projectBudgetDec = MoneyDecimal.from(project.budget);

  const resultData: BudgetSummaryData = {
    currency: project.currency,
    totalBudget: projectBudgetDec.isZero()
      ? totalRevised
      : projectBudgetDec.toNumber(2),
    totalEstimated,
    totalRevised,
    totalActual,
    totalVariance,
    variancePercent,
    isOverBudget: totalActualDec.gt(totalRevisedDec),
    percentSpent: totalRevisedDec.isPositive()
      ? totalActualDec.div(totalRevisedDec, 6).times(100).toFixed(1)
      : 0,
    itemCount: budgetItems.length,
  };

  await cacheService.set(cacheKey, resultData, 300);

  return { data: resultData };
};

export const getBudgetItems = async (
  projectId: string,
  tenantId: string,
  query: {
    category?: string;
    status?: string;
    page?: number;
    limit?: number;
    [key: string]: unknown;
  } = {},
) => {
  const { category, status, page = 1, limit = 20 } = query;
  const skip = (page - 1) * limit;

  const where = {
    projectId,
    tenantId,
    deletedAt: null,
    ...(category && { category }),
    ...(status && { status }),
  };

  const [items, total] = await Promise.all([
    prisma.budgetItem.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.budgetItem.count({ where }),
  ]);

  return {
    data: items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getBudgetItemById = async (
  id: string,
  tenantId: string,
): Promise<{ data?: unknown; error?: string }> => {
  const item = await prisma.budgetItem.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      costCode: true,
      expenses: {
        where: { deletedAt: null },
        orderBy: { expenseDate: "desc" },
        take: 20,
      },
      transfersFrom: {
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
      },
      transfersTo: {
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!item) {
    return { error: "NOT_FOUND" };
  }

  return { data: item };
};

export interface CreateBudgetItemParams {
  tenantId: string;
  projectId: string;
  category: string;
  description: string;
  estimatedCost: number | string;
  costCodeId?: string | null;
  estimatedQuantity?: number | string | null;
  unit?: string | null;
  status?: string;
  notes?: string;
  dueDate?: string | Date | null;
  alertThreshold?: number | string | null;
}

export const createBudgetItem = async (params: CreateBudgetItemParams) => {
  const {
    tenantId,
    projectId,
    category,
    description,
    estimatedCost,
    costCodeId,
    estimatedQuantity,
    unit,
    status,
    notes,
    dueDate,
    alertThreshold,
  } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const budgetItem = await prisma.budgetItem.create({
    data: {
      tenantId,
      projectId,
      category,
      description,
      estimatedCost: toMoneyNumber(estimatedCost, 2),
      revisedCost: toMoneyNumber(estimatedCost, 2),
      ...(costCodeId !== undefined ? { costCodeId } : {}),
      ...(estimatedQuantity !== undefined && estimatedQuantity !== null
        ? { estimatedQuantity: toMoneyNumber(estimatedQuantity, 4) }
        : {}),
      ...(unit !== undefined ? { unit } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(notes !== undefined ? { notes } : {}),
      ...(dueDate ? { dueDate: new Date(dueDate) } : {}),
      ...(alertThreshold !== undefined && alertThreshold !== null
        ? { alertThreshold: toMoneyNumber(alertThreshold, 2) }
        : {}),
    },
  });

  await cacheService.del(`analytics:${tenantId}:${projectId}:budget`);
  await cacheService.del(`analytics:${tenantId}:${projectId}:budget:summary`);
  await cacheService.del(`analytics:${tenantId}:${projectId}:burndown`);

  return { data: budgetItem };
};

export interface UpdateBudgetItemData {
  costCodeId?: string | null;
  description?: string;
  category?: string;
  estimatedCost?: number | string;
  actualCost?: number | string;
  estimatedQuantity?: number | string | null;
  unit?: string | null;
  status?: string;
  notes?: string;
  dueDate?: string | Date | null;
  alertThreshold?: number | string | null;
}

export const updateBudgetItem = async (
  id: string,
  tenantId: string,
  data: UpdateBudgetItemData,
) => {
  const existing = await prisma.budgetItem.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const updateData: Record<string, unknown> = {};
  if (data.costCodeId !== undefined) updateData.costCodeId = data.costCodeId;
  if (data.description !== undefined) updateData.description = data.description;
  if (data.category !== undefined) updateData.category = data.category;
  if (data.estimatedCost !== undefined) {
    const newEstimatedCost = MoneyDecimal.from(data.estimatedCost);
    updateData.estimatedCost = newEstimatedCost.toNumber(2);
    if (data.actualCost !== undefined) {
      const currentEstimated = MoneyDecimal.from(existing.estimatedCost);
      const currentRevised =
        existing.revisedCost !== undefined && existing.revisedCost !== null
          ? MoneyDecimal.from(existing.revisedCost)
          : currentEstimated;
      updateData.revisedCost = currentRevised
        .plus(newEstimatedCost.minus(currentEstimated))
        .toNumber(2);
    }
  }
  if (data.actualCost !== undefined) {
    updateData.actualCost = toMoneyNumber(data.actualCost, 2);
  }
  if (data.estimatedQuantity !== undefined) {
    updateData.estimatedQuantity =
      data.estimatedQuantity !== null
        ? toMoneyNumber(data.estimatedQuantity, 4)
        : null;
  }
  if (data.unit !== undefined) updateData.unit = data.unit;
  if (data.status !== undefined) updateData.status = data.status;
  if (data.notes !== undefined) updateData.notes = data.notes;
  if (data.dueDate !== undefined) {
    updateData.dueDate = data.dueDate ? new Date(data.dueDate) : null;
  }
  if (data.alertThreshold !== undefined) {
    updateData.alertThreshold =
      data.alertThreshold !== null
        ? toMoneyNumber(data.alertThreshold, 2)
        : null;
  }

  const updated = await runInTransaction(async (tx) => {
    await tx.budgetItem.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: updateData,
    });

    if (data.actualCost === undefined) {
      const { recalculateBudgetItemActualCost } =
        await import("@/modules/budget/services/budget-recalc.service.js");
      await recalculateBudgetItemActualCost(tx, id, tenantId);
    }

    return tx.budgetItem.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
  });

  await cacheService.del(`analytics:${tenantId}:${existing.projectId}:budget`);
  await cacheService.del(
    `analytics:${tenantId}:${existing.projectId}:budget:summary`,
  );
  await cacheService.del(
    `analytics:${tenantId}:${existing.projectId}:burndown`,
  );

  return { data: updated };
};

export const updateBudgetThreshold = async (
  id: string,
  tenantId: string,
  alertThreshold: number,
) => {
  const existing = await prisma.budgetItem.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const updated = await runInTransaction(async (tx) => {
    await tx.budgetItem.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: { alertThreshold, alertSent: false },
    });

    // Dynamically import recalculate to avoid circular dependency issues if any
    const { recalculateBudgetItemActualCost } =
      await import("@/modules/budget/services/budget-recalc.service.js");
    await recalculateBudgetItemActualCost(tx, id, tenantId);

    return tx.budgetItem.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
  });

  await cacheService.del(`analytics:${tenantId}:${existing.projectId}:budget`);
  await cacheService.del(
    `analytics:${tenantId}:${existing.projectId}:budget:summary`,
  );

  return { data: updated };
};

export const deleteBudgetItem = async (id: string, tenantId: string) => {
  const existing = await prisma.budgetItem.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" };
  }

  const result = await prisma.budgetItem.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  await cacheService.del(`analytics:${tenantId}:${existing.projectId}:budget`);
  await cacheService.del(
    `analytics:${tenantId}:${existing.projectId}:budget:summary`,
  );
  await cacheService.del(
    `analytics:${tenantId}:${existing.projectId}:burndown`,
  );

  return { data: true };
};

export const bulkCreateBudgetItems = async (
  tenantId: string,
  projectId: string,
  items: Record<string, unknown>[],
) => {
  const data = items.map((i) => ({
    tenantId,
    projectId,
    category: String(i.category || ""),
    description: String(i.description || ""),
    notes: i.notes ? String(i.notes) : null,
    estimatedCost: toMoneyNumber(toDecimalInput(i.estimatedCost), 2),
    revisedCost: toMoneyNumber(toDecimalInput(i.estimatedCost), 2),
    actualCost: i.actualCost
      ? toMoneyNumber(toDecimalInput(i.actualCost), 2)
      : 0,
    dueDate: i.dueDate ? new Date(i.dueDate as string) : undefined,
  }));
  const result = await prisma.budgetItem.createMany({
    data,
    skipDuplicates: true,
  });

  await cacheService.del(`analytics:${tenantId}:${projectId}:budget`);
  await cacheService.del(`analytics:${tenantId}:${projectId}:budget:summary`);
  await cacheService.del(`analytics:${tenantId}:${projectId}:burndown`);

  return result;
};
