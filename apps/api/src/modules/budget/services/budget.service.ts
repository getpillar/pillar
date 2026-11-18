import { runInTransaction, prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { calculateBudgetBurndown } from "@/modules/budget/domain/burndown.rules.js";

const getEffectiveBudget = (item: {
  estimatedCost: unknown;
  revisedCost?: unknown;
}): number =>
  item.revisedCost !== undefined && item.revisedCost !== null
    ? Number(item.revisedCost)
    : Number(item.estimatedCost);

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
  const totalEstimated = budgetItems.reduce(
    (sum, item) => sum + Number(item.estimatedCost),
    0,
  );
  const totalRevised = budgetItems.reduce(
    (sum, item) => sum + getEffectiveBudget(item),
    0,
  );
  const totalActual = budgetItems.reduce(
    (sum, item) => sum + Number(item.actualCost),
    0,
  );
  const totalVariance = totalRevised - totalActual;
  const variancePercent =
    totalRevised > 0 ? ((totalVariance / totalRevised) * 100).toFixed(2) : 0;

  const byCategory: Record<
    string,
    {
      estimated: number;
      revised: number;
      actual: number;
      variance: number;
      count: number;
    }
  > = {};
  budgetItems.forEach((item) => {
    let cat = byCategory[item.category];
    if (!cat) {
      cat = { estimated: 0, revised: 0, actual: 0, variance: 0, count: 0 };
      byCategory[item.category] = cat;
    }
    cat.estimated += Number(item.estimatedCost);
    cat.revised += getEffectiveBudget(item);
    cat.actual += Number(item.actualCost);
    cat.variance = cat.revised - cat.actual;
    cat.count += 1;
  });

  const byStatus = {
    pending: budgetItems.filter((i) => i.status === "pending").length,
    approved: budgetItems.filter((i) => i.status === "approved").length,
    paid: budgetItems.filter((i) => i.status === "paid").length,
  };

  const overBudgetItems = budgetItems.filter(
    (item) => Number(item.actualCost) > getEffectiveBudget(item),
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

  const dailySpending: Record<string, number> = {};
  expenses.forEach((exp) => {
    const dateKey = exp.expenseDate.toISOString().split("T")[0] ?? "";
    // eslint-disable-next-line security/detect-object-injection
    dailySpending[dateKey] = (dailySpending[dateKey] || 0) + Number(exp.amount);
  });

  const resultData = {
    currency: project.currency,
    summary: {
      totalBudget: Number(project.budget) || totalRevised,
      totalEstimated,
      totalRevised,
      totalActual,
      totalVariance,
      variancePercent: Number(variancePercent),
      isOverBudget: totalActual > totalRevised,
      percentSpent:
        totalRevised > 0 ? ((totalActual / totalRevised) * 100).toFixed(1) : 0,
    },
    byCategory,
    byStatus,
    overBudgetItems: overBudgetItems.map((i) => {
      const revised = getEffectiveBudget(i);
      return {
        id: i.id,
        category: i.category,
        description: i.description,
        estimated: Number(i.estimatedCost),
        revised,
        actual: Number(i.actualCost),
        overBy: Number(i.actualCost) - revised,
      };
    }),
    spendingTrend: Object.entries(dailySpending).map(([date, amount]) => ({
      date,
      amount,
    })),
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
      estimatedCost: getEffectiveBudget(i),
    })),
    expenses: expenses.map((e) => ({
      expenseDate: e.expenseDate,
      amount: Number(e.amount),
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
  const totalEstimated = budgetItems.reduce(
    (sum, item) => sum + Number(item.estimatedCost),
    0,
  );
  const totalRevised = budgetItems.reduce(
    (sum, item) => sum + getEffectiveBudget(item),
    0,
  );
  const totalActual = budgetItems.reduce(
    (sum, item) => sum + Number(item.actualCost),
    0,
  );
  const totalVariance = totalRevised - totalActual;
  const variancePercent =
    totalRevised > 0
      ? Number(((totalVariance / totalRevised) * 100).toFixed(2))
      : 0;

  const resultData: BudgetSummaryData = {
    currency: project.currency,
    totalBudget: Number(project.budget) || totalRevised,
    totalEstimated,
    totalRevised,
    totalActual,
    totalVariance,
    variancePercent,
    isOverBudget: totalActual > totalRevised,
    percentSpent:
      totalRevised > 0 ? ((totalActual / totalRevised) * 100).toFixed(1) : 0,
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
      estimatedCost: Number(estimatedCost),
      revisedCost: Number(estimatedCost),
      ...(costCodeId !== undefined ? { costCodeId } : {}),
      ...(estimatedQuantity !== undefined && estimatedQuantity !== null
        ? { estimatedQuantity: Number(estimatedQuantity) }
        : {}),
      ...(unit !== undefined ? { unit } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(notes !== undefined ? { notes } : {}),
      ...(dueDate ? { dueDate: new Date(dueDate) } : {}),
      ...(alertThreshold !== undefined && alertThreshold !== null
        ? { alertThreshold: Number(alertThreshold) }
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
    const newEstimatedCost = Number(data.estimatedCost);
    updateData.estimatedCost = newEstimatedCost;
    if (data.actualCost !== undefined) {
      const currentEstimated = Number(existing.estimatedCost);
      const currentRevised =
        existing.revisedCost !== undefined && existing.revisedCost !== null
          ? Number(existing.revisedCost)
          : currentEstimated;
      updateData.revisedCost =
        currentRevised + (newEstimatedCost - currentEstimated);
    }
  }
  if (data.actualCost !== undefined) {
    updateData.actualCost = Number(data.actualCost);
  }
  if (data.estimatedQuantity !== undefined) {
    updateData.estimatedQuantity =
      data.estimatedQuantity !== null ? Number(data.estimatedQuantity) : null;
  }
  if (data.unit !== undefined) updateData.unit = data.unit;
  if (data.status !== undefined) updateData.status = data.status;
  if (data.notes !== undefined) updateData.notes = data.notes;
  if (data.dueDate !== undefined) {
    updateData.dueDate = data.dueDate ? new Date(data.dueDate) : null;
  }
  if (data.alertThreshold !== undefined) {
    updateData.alertThreshold =
      data.alertThreshold !== null ? Number(data.alertThreshold) : null;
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
    estimatedCost: Number(i.estimatedCost),
    revisedCost: Number(i.estimatedCost),
    actualCost: i.actualCost ? Number(i.actualCost) : 0,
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
