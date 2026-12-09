import { runInTransaction, prisma } from "@pillar/database";
import { MoneyDecimal, toMoneyNumber } from "@pillar/shared";
import { recalculateBudgetItemActualCost } from "@/modules/budget/services/budget-recalc.service.js";
import { checkSegregationOfDuties } from "@/common/services/financial-controls.service.js";
import {
  validateExpenseTransition,
  isExpenseEditable,
} from "@/modules/budget/domain/expense.rules.js";
import {
  checkOpenAccountingPeriod,
  resolveTransactionFxSnapshot,
  type PeriodCheckDbClient,
} from "@/modules/finance/domain/accounting-period.rules.js";
import {
  resolveRestrictedProjectIds,
  resolveScopedProjectFilter,
  type ProjectAccessScope,
} from "@/plugins/rbac.plugin.js";

export const getExpenses = async (
  projectId: string | undefined,
  tenantId: string,
  query: {
    category?: string;
    status?: string;
    startDate?: string;
    endDate?: string;
    page: number;
    limit: number;
  },
  accessScope?: ProjectAccessScope,
) => {
  const { category, status, startDate, endDate, page, limit } = query;

  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );
  const projectFilter = resolveScopedProjectFilter(
    projectId,
    allowedProjectIds,
  );

  const where = {
    tenantId,
    deletedAt: null,
    ...(projectFilter !== undefined && { projectId: projectFilter }),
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
        project: { select: { id: true, name: true } },
        budgetItem: { select: { category: true, description: true } },
        creator: { select: { id: true, name: true } },
      },
    }),
    prisma.expense.count({ where }),
  ]);

  const baseWhere = {
    tenantId,
    deletedAt: null,
    ...(projectFilter !== undefined && { projectId: projectFilter }),
  };

  const [totals, currencyGroups] = await Promise.all([
    prisma.expense.aggregate({
      where: baseWhere,
      _sum: { amount: true },
      _count: true,
    }),
    typeof prisma.expense.groupBy === "function"
      ? prisma.expense.groupBy({
          by: ["currency"],
          where: baseWhere,
          _sum: { amount: true },
          _count: { _all: true },
        })
      : Promise.resolve(null),
  ]);

  const currencyBucketMap = new Map<
    string,
    { totalAmount: MoneyDecimal; count: number }
  >();
  if (Array.isArray(currencyGroups)) {
    for (const group of currencyGroups) {
      const currency = (group.currency || "USD").trim().toUpperCase();
      const prev = currencyBucketMap.get(currency) ?? {
        totalAmount: MoneyDecimal.zero(),
        count: 0,
      };
      const groupCount =
        typeof group._count === "number"
          ? group._count
          : (group._count?._all ?? 0);
      currencyBucketMap.set(currency, {
        totalAmount: prev.totalAmount.plus(group._sum.amount),
        count: prev.count + groupCount,
      });
    }
  }

  const totalsByCurrency = Array.from(currencyBucketMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, bucket]) => ({
      currency,
      totalAmount: bucket.totalAmount.toNumber(2),
      count: bucket.count,
    }));

  const hasMixedCurrencies = totalsByCurrency.length > 1;
  const resolvedCurrency =
    totalsByCurrency.length === 1
      ? totalsByCurrency[0]?.currency
      : hasMixedCurrencies
        ? "MIXED"
        : undefined;

  return {
    data: {
      items: expenses,
      totals: {
        totalAmount: hasMixedCurrencies
          ? null
          : totalsByCurrency.length === 1
            ? (totalsByCurrency[0]?.totalAmount ?? 0)
            : toMoneyNumber(totals._sum.amount, 2),
        count: totals._count,
        currency: resolvedCurrency,
        hasMixedCurrencies,
        totalsByCurrency,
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

export const getExpenseById = async (id: string, tenantId: string) => {
  const expense = await prisma.expense.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      project: { select: { id: true, name: true } },
      budgetItem: { select: { id: true, category: true, description: true } },
      creator: { select: { id: true, name: true, email: true } },
    },
  });

  if (!expense) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: expense };
};

export interface CreateExpenseParams {
  tenantId: string;
  userId: string;
  projectId: string;
  budgetItemId?: string | null;
  amount: number | string;
  description: string;
  category: string;
  expenseDate: string | Date;
  currency?: string | null;
  vendor?: string | null;
  receiptUrl?: string | null;
}

export const createExpense = async (params: CreateExpenseParams) => {
  const {
    tenantId,
    userId,
    projectId,
    budgetItemId,
    amount,
    currency,
    vendor,
    description,
    category,
    receiptUrl,
    expenseDate,
  } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const periodDb = prisma as unknown as PeriodCheckDbClient;
  const projectLegalEntityId =
    (project as { legalEntityId?: string | null }).legalEntityId ?? null;
  const periodCheck = await checkOpenAccountingPeriod(periodDb, {
    tenantId,
    postingDate: expenseDate,
    legalEntityId: projectLegalEntityId,
  });
  if (!periodCheck.open) {
    return {
      error: "CLOSED_PERIOD" as const,
      message: periodCheck.message,
    };
  }

  const fxSnapshot = await resolveTransactionFxSnapshot(periodDb, {
    tenantId,
    amount,
    currency: currency || project.currency || "USD",
    projectId,
    legalEntityId: projectLegalEntityId,
    postingDate: expenseDate,
  });

  if (budgetItemId) {
    const budgetItem = await prisma.budgetItem.findFirst({
      where: {
        id: budgetItemId,
        tenantId,
        projectId,
      },
    });

    if (!budgetItem) {
      return { error: "INVALID_BUDGET_ITEM" as const };
    }
  }

  const expense = await runInTransaction(async (tx) => {
    const exp = await tx.expense.create({
      data: {
        projectId,
        budgetItemId: budgetItemId ?? null,
        amount: toMoneyNumber(amount, 2),
        description,
        category,
        currency: fxSnapshot.currency,
        baseCurrency: fxSnapshot.baseCurrency,
        fxRate: fxSnapshot.fxRate,
        baseAmount: fxSnapshot.baseAmount,
        vendor: vendor ?? null,
        receiptUrl: receiptUrl ?? null,
        tenantId,
        createdBy: userId,
        status: "pending",
        expenseDate: new Date(expenseDate),
      },
    });

    if (budgetItemId) {
      await recalculateBudgetItemActualCost(tx, budgetItemId, tenantId);
    }

    return exp;
  });

  return { data: expense };
};

export interface UpdateExpenseInput {
  budgetItemId?: string | null;
  amount?: number | string;
  vendor?: string | null;
  description?: string;
  category?: string;
  receiptUrl?: string | null;
  expenseDate?: string | Date;
  currency?: string | null;
}

export const updateExpense = async (
  id: string,
  tenantId: string,
  data: UpdateExpenseInput,
) => {
  const existing = await prisma.expense.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  // Financial integrity check: Cannot modify approved or rejected expenses
  if (!isExpenseEditable(existing.status)) {
    return {
      error: "IMMUTABLE_EXPENSE" as const,
      message: `Cannot modify an expense with status '${existing.status}'. Only pending expenses may be edited.`,
    };
  }

  const targetDate = data.expenseDate ?? existing.expenseDate;
  const periodDb = prisma as unknown as PeriodCheckDbClient;
  const periodCheck = await checkOpenAccountingPeriod(periodDb, {
    tenantId,
    postingDate: targetDate,
  });
  if (!periodCheck.open) {
    return {
      error: "CLOSED_PERIOD" as const,
      message: periodCheck.message,
    };
  }

  if (data.budgetItemId && data.budgetItemId !== existing.budgetItemId) {
    const budgetItem = await prisma.budgetItem.findFirst({
      where: {
        id: data.budgetItemId,
        tenantId,
        projectId: existing.projectId,
      },
    });

    if (!budgetItem) {
      return { error: "INVALID_BUDGET_ITEM" as const };
    }
  }

  const updateData: Record<string, unknown> = {};
  if (data.budgetItemId !== undefined)
    updateData.budgetItemId = data.budgetItemId;
  if (data.amount !== undefined)
    updateData.amount = toMoneyNumber(data.amount, 2);
  if (data.vendor !== undefined) updateData.vendor = data.vendor;
  if (data.description !== undefined) updateData.description = data.description;
  if (data.category !== undefined) updateData.category = data.category;
  if (data.receiptUrl !== undefined) updateData.receiptUrl = data.receiptUrl;
  if (data.currency !== undefined) updateData.currency = data.currency;
  if (data.expenseDate !== undefined) {
    updateData.expenseDate =
      typeof data.expenseDate === "string"
        ? new Date(data.expenseDate)
        : data.expenseDate;
  }

  if (
    data.amount !== undefined ||
    data.currency !== undefined ||
    data.expenseDate !== undefined
  ) {
    const fxSnapshot = await resolveTransactionFxSnapshot(periodDb, {
      tenantId,
      amount: (data.amount ?? existing.amount) as Parameters<
        typeof toMoneyNumber
      >[0],
      currency: data.currency ?? existing.currency,
      projectId: existing.projectId,
      postingDate: targetDate,
    });
    updateData.currency = fxSnapshot.currency;
    updateData.baseCurrency = fxSnapshot.baseCurrency;
    updateData.fxRate = fxSnapshot.fxRate;
    updateData.baseAmount = fxSnapshot.baseAmount;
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
      await recalculateBudgetItemActualCost(tx, data.budgetItemId, tenantId);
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
    return { error: "NOT_FOUND" as const };
  }

  const periodCheck = await checkOpenAccountingPeriod(
    prisma as unknown as PeriodCheckDbClient,
    {
      tenantId,
      postingDate: existing.expenseDate,
    },
  );
  if (!periodCheck.open) {
    return {
      error: "CLOSED_PERIOD" as const,
      message: periodCheck.message,
    };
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
  const existing = await prisma.expense.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  const periodCheck = await checkOpenAccountingPeriod(
    prisma as unknown as PeriodCheckDbClient,
    {
      tenantId,
      postingDate: existing.expenseDate,
    },
  );
  if (!periodCheck.open) {
    return {
      error: "CLOSED_PERIOD" as const,
      message: periodCheck.message,
    };
  }

  const transitionCheck = validateExpenseTransition(
    existing.status,
    "approved",
  );
  if (transitionCheck.error) {
    return {
      error: "INVALID_TRANSITION" as const,
      message: transitionCheck.error || `Expense is already ${existing.status}`,
    };
  }

  const sodCheck = await checkSegregationOfDuties(prisma, {
    tenantId,
    domain: "expenses",
    creatorId: existing.createdBy,
    approverId: userId,
    amount: existing.amount,
    entityLabel: "expense",
  });

  if (!sodCheck.allowed) {
    return {
      error: "SOD_VIOLATION" as const,
      message: sodCheck.message,
    };
  }

  if (existing.budgetItemId) {
    const budgetItem = await prisma.budgetItem.findFirst({
      where: {
        id: existing.budgetItemId,
        tenantId,
        deletedAt: null,
      },
    });

    if (!budgetItem) {
      return {
        error: "BUDGET_ITEM_DELETED" as const,
        message: "Cannot approve expense: assigned budget item was deleted",
      };
    }
  }

  const expense = await runInTransaction(async (tx) => {
    const updated = await tx.expense.updateMany({
      where: { id, tenantId, status: "pending", deletedAt: null },
      data: { status: "approved", approvedBy: userId, approvedAt: new Date() },
    });

    if (updated && updated.count > 0 && existing.budgetItemId) {
      await recalculateBudgetItemActualCost(
        tx,
        existing.budgetItemId,
        tenantId,
      );
    }
    return updated;
  });

  if (!expense || expense.count === 0) {
    const current = await prisma.expense.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!current) {
      return { error: "NOT_FOUND" as const };
    }
    return {
      error: "INVALID_TRANSITION" as const,
      message: `Expense is already ${current.status}`,
    };
  }

  const updated = await prisma.expense.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      project: { select: { id: true, name: true } },
      budgetItem: { select: { id: true, category: true, description: true } },
      creator: { select: { id: true, name: true } },
    },
  });
  return { data: updated };
};

export const rejectExpense = async (
  id: string,
  tenantId: string,
  _userId?: string,
) => {
  const expense = await runInTransaction(async (tx) => {
    const updated = await tx.expense.updateMany({
      where: { id, tenantId, status: "pending", deletedAt: null },
      data: { status: "rejected" },
    });

    if (updated && updated.count > 0) {
      const exp = await tx.expense.findFirst({
        where: { id, tenantId, deletedAt: null },
      });
      if (exp?.budgetItemId) {
        await recalculateBudgetItemActualCost(tx, exp.budgetItemId, tenantId);
      }
    }
    return updated;
  });

  if (!expense || expense.count === 0) {
    const existing = await prisma.expense.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) {
      return { error: "NOT_FOUND" as const };
    }
    const transitionCheck = validateExpenseTransition(
      existing.status,
      "rejected",
    );
    return {
      error: "INVALID_TRANSITION" as const,
      message: transitionCheck.error || `Expense is already ${existing.status}`,
    };
  }

  const updated = await prisma.expense.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      project: { select: { id: true, name: true } },
      budgetItem: { select: { id: true, category: true, description: true } },
      creator: { select: { id: true, name: true } },
    },
  });
  return { data: updated };
};

export const transitionExpenseStatus = async (
  id: string,
  tenantId: string,
  targetStatus: "approved" | "rejected" | "pending",
  userId: string,
) => {
  if (targetStatus === "approved") {
    return approveExpense(id, tenantId, userId);
  }
  if (targetStatus === "rejected") {
    return rejectExpense(id, tenantId, userId);
  }
  if (targetStatus === "pending") {
    const existing = await prisma.expense.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) {
      return { error: "NOT_FOUND" as const };
    }
    const transitionCheck = validateExpenseTransition(
      existing.status,
      "pending",
    );
    if (!transitionCheck.valid) {
      return {
        error: "INVALID_TRANSITION" as const,
        message: transitionCheck.error,
      };
    }

    await runInTransaction(async (tx) => {
      await tx.expense.updateMany({
        where: { id, tenantId, status: "rejected", deletedAt: null },
        data: { status: "pending", approvedBy: null, approvedAt: null },
      });
      if (existing.budgetItemId) {
        await recalculateBudgetItemActualCost(
          tx,
          existing.budgetItemId,
          tenantId,
        );
      }
    });

    const updated = await prisma.expense.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        project: { select: { id: true, name: true } },
        budgetItem: { select: { id: true, category: true, description: true } },
        creator: { select: { id: true, name: true } },
      },
    });
    return { data: updated };
  }

  return {
    error: "INVALID_TRANSITION" as const,
    message: `Unsupported target status '${targetStatus}'`,
  };
};
