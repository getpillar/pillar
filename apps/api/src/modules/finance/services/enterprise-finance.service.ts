import { prisma } from "@pillar/database";
import {
  MoneyDecimal,
  type CreateLegalEntityPayload,
  type UpdateLegalEntityPayload,
  type CreateAccountingPeriodPayload,
  type TransitionAccountingPeriodPayload,
  type UpsertFxRatePayload,
  type ConsolidatedEntityRowDTO,
  type ConsolidatedFinancialReportDTO,
} from "@pillar/shared";
import { cacheService } from "@/plugins/cache.plugin.js";
import {
  lookupFxRate,
  normalizeCurrency,
} from "@/modules/finance/domain/accounting-period.rules.js";

function toDateOnly(input: string): Date {
  const parsed = new Date(input);
  return new Date(
    Date.UTC(
      parsed.getUTCFullYear(),
      parsed.getUTCMonth(),
      parsed.getUTCDate(),
    ),
  );
}

async function wouldCreateCycle(
  tenantId: string,
  entityId: string,
  candidateParentId: string,
): Promise<boolean> {
  if (entityId === candidateParentId) return true;
  let cursor: string | null = candidateParentId;
  const visited = new Set<string>([entityId]);

  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    const parent: { parentEntityId: string | null } | null =
      await prisma.legalEntity.findFirst({
        where: { id: cursor, tenantId, deletedAt: null },
        select: { parentEntityId: true },
      });
    cursor = parent?.parentEntityId ?? null;
  }

  return false;
}

export const listLegalEntities = async (tenantId: string) => {
  const entities = await prisma.legalEntity.findMany({
    where: { tenantId, deletedAt: null },
    orderBy: [{ parentEntityId: "asc" }, { code: "asc" }],
    include: {
      _count: {
        select: {
          projects: { where: { deletedAt: null } },
          childEntities: { where: { deletedAt: null } },
        },
      },
    },
  });

  return { data: entities };
};

export const createLegalEntity = async (
  tenantId: string,
  userId: string,
  payload: CreateLegalEntityPayload,
) => {
  const duplicate = await prisma.legalEntity.findFirst({
    where: { tenantId, code: payload.code, deletedAt: null },
    select: { id: true },
  });
  if (duplicate) {
    return {
      error: "DUPLICATE_CODE" as const,
      message: `Legal entity code "${payload.code}" already exists.`,
    };
  }

  if (payload.parentEntityId) {
    const parent = await prisma.legalEntity.findFirst({
      where: { id: payload.parentEntityId, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!parent) {
      return {
        error: "PARENT_NOT_FOUND" as const,
        message: "Parent legal entity not found.",
      };
    }
  }

  const created = await prisma.legalEntity.create({
    data: {
      tenantId,
      parentEntityId: payload.parentEntityId ?? null,
      name: payload.name,
      code: payload.code,
      entityType: payload.entityType,
      ownershipPercentage: payload.ownershipPercentage,
      baseCurrency: payload.baseCurrency,
      taxId: payload.taxId ?? null,
    },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "created",
      entityType: "legal_entity",
      entityId: created.id,
      entityName: `${created.code} — ${created.name}`,
    },
  });

  await cacheService.invalidateByTenantAndPattern(tenantId, "*finance*");
  return { data: created };
};

export const updateLegalEntity = async (
  id: string,
  tenantId: string,
  userId: string,
  payload: UpdateLegalEntityPayload,
) => {
  const existing = await prisma.legalEntity.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  if (payload.code && payload.code !== existing.code) {
    const dup = await prisma.legalEntity.findFirst({
      where: { tenantId, code: payload.code, deletedAt: null, id: { not: id } },
      select: { id: true },
    });
    if (dup) {
      return {
        error: "DUPLICATE_CODE" as const,
        message: `Legal entity code "${payload.code}" already exists.`,
      };
    }
  }

  if (payload.parentEntityId) {
    const parent = await prisma.legalEntity.findFirst({
      where: { id: payload.parentEntityId, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!parent) {
      return {
        error: "PARENT_NOT_FOUND" as const,
        message: "Parent legal entity not found.",
      };
    }
    if (await wouldCreateCycle(tenantId, id, payload.parentEntityId)) {
      return {
        error: "HIERARCHY_CYCLE" as const,
        message: "Cannot assign a descendant or self as parent legal entity.",
      };
    }
  }

  const updated = await prisma.legalEntity.update({
    where: { id },
    data: {
      ...(payload.name !== undefined ? { name: payload.name } : {}),
      ...(payload.code !== undefined ? { code: payload.code } : {}),
      ...(payload.parentEntityId !== undefined
        ? { parentEntityId: payload.parentEntityId }
        : {}),
      ...(payload.entityType !== undefined
        ? { entityType: payload.entityType }
        : {}),
      ...(payload.ownershipPercentage !== undefined
        ? { ownershipPercentage: payload.ownershipPercentage }
        : {}),
      ...(payload.baseCurrency !== undefined
        ? { baseCurrency: payload.baseCurrency }
        : {}),
      ...(payload.taxId !== undefined ? { taxId: payload.taxId } : {}),
      ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
    },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "updated",
      entityType: "legal_entity",
      entityId: updated.id,
      entityName: `${updated.code} — ${updated.name}`,
    },
  });

  await cacheService.invalidateByTenantAndPattern(tenantId, "*finance*");
  return { data: updated };
};

export const deleteLegalEntity = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const existing = await prisma.legalEntity.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      _count: {
        select: {
          projects: { where: { deletedAt: null } },
          childEntities: { where: { deletedAt: null } },
        },
      },
    },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  if (existing._count.projects > 0 || existing._count.childEntities > 0) {
    return {
      error: "HAS_DEPENDENCIES" as const,
      message:
        "Cannot delete legal entity with active projects or child subsidiaries. Reassign them first.",
    };
  }

  await prisma.legalEntity.updateMany({
    where: { id, tenantId, deletedAt: null },
    data: { deletedAt: new Date(), isActive: false },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: "deleted",
      entityType: "legal_entity",
      entityId: existing.id,
      entityName: `${existing.code} — ${existing.name}`,
    },
  });

  return { data: true };
};

export const assignProjectLegalEntity = async (
  projectId: string,
  tenantId: string,
  userId: string,
  legalEntityId: string | null,
) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true, name: true },
  });
  if (!project) {
    return { error: "PROJECT_NOT_FOUND" as const };
  }

  if (legalEntityId) {
    const entity = await prisma.legalEntity.findFirst({
      where: { id: legalEntityId, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!entity) {
      return { error: "ENTITY_NOT_FOUND" as const };
    }
  }

  const updated = await prisma.project.update({
    where: { id: projectId },
    data: { legalEntityId },
    select: {
      id: true,
      name: true,
      currency: true,
      legalEntityId: true,
    },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      projectId,
      userId,
      action: "updated",
      entityType: "project",
      entityId: projectId,
      entityName: project.name,
      changes: { legalEntityId },
    },
  });

  return { data: updated };
};

export const listAccountingPeriods = async (
  tenantId: string,
  filters?: { legalEntityId?: string; status?: string },
) => {
  const periods = await prisma.accountingPeriod.findMany({
    where: {
      tenantId,
      deletedAt: null,
      ...(filters?.legalEntityId
        ? { legalEntityId: filters.legalEntityId }
        : {}),
      ...(filters?.status ? { status: filters.status } : {}),
    },
    orderBy: [{ fiscalYear: "desc" }, { periodNumber: "desc" }],
  });

  return { data: periods };
};

export const createAccountingPeriod = async (
  tenantId: string,
  userId: string,
  payload: CreateAccountingPeriodPayload,
) => {
  if (payload.legalEntityId) {
    const entity = await prisma.legalEntity.findFirst({
      where: { id: payload.legalEntityId, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!entity) {
      return {
        error: "ENTITY_NOT_FOUND" as const,
        message: "Legal entity not found.",
      };
    }
  }

  const startDate = toDateOnly(payload.startDate);
  const endDate = toDateOnly(payload.endDate);

  const overlapping = await prisma.accountingPeriod.findFirst({
    where: {
      tenantId,
      deletedAt: null,
      legalEntityId: payload.legalEntityId ?? null,
      startDate: { lte: endDate },
      endDate: { gte: startDate },
    },
    select: { id: true, name: true },
  });

  if (overlapping) {
    return {
      error: "OVERLAPPING_PERIOD" as const,
      message: `Accounting period dates overlap with existing period "${overlapping.name}".`,
    };
  }

  const isClosed = payload.status !== "open";
  const period = await prisma.accountingPeriod.create({
    data: {
      tenantId,
      legalEntityId: payload.legalEntityId ?? null,
      name: payload.name,
      fiscalYear: payload.fiscalYear,
      periodNumber: payload.periodNumber,
      startDate,
      endDate,
      status: payload.status,
      closedAt: isClosed ? new Date() : null,
      closedBy: isClosed ? userId : null,
      notes: payload.notes ?? null,
    },
  });

  return { data: period };
};

export const transitionAccountingPeriod = async (
  id: string,
  tenantId: string,
  userId: string,
  payload: TransitionAccountingPeriodPayload,
) => {
  const existing = await prisma.accountingPeriod.findFirst({
    where: { id, tenantId, deletedAt: null },
  });
  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  if (existing.status === "hard_closed" && payload.status !== "hard_closed") {
    return {
      error: "HARD_CLOSED_IMMUTABLE" as const,
      message: `Accounting period "${existing.name}" is hard_closed and cannot be reopened.`,
    };
  }

  const isClosing = payload.status !== "open";
  const updated = await prisma.accountingPeriod.update({
    where: { id },
    data: {
      status: payload.status,
      closedAt: isClosing ? (existing.closedAt ?? new Date()) : null,
      closedBy: isClosing ? (existing.closedBy ?? userId) : null,
      ...(payload.notes !== undefined ? { notes: payload.notes } : {}),
    },
  });

  await prisma.activityLog.create({
    data: {
      tenantId,
      userId,
      action: isClosing ? "closed" : "reopened",
      entityType: "accounting_period",
      entityId: updated.id,
      entityName: updated.name,
      changes: { fromStatus: existing.status, toStatus: payload.status },
    },
  });

  return { data: updated };
};

export const listFxRates = async (
  tenantId: string,
  filters?: { baseCurrency?: string; quoteCurrency?: string },
) => {
  const normalizedBase = normalizeCurrency(filters?.baseCurrency);
  const normalizedQuote = normalizeCurrency(filters?.quoteCurrency);

  const rates = await prisma.fxRate.findMany({
    where: {
      tenantId,
      ...(normalizedBase ? { baseCurrency: normalizedBase } : {}),
      ...(normalizedQuote ? { quoteCurrency: normalizedQuote } : {}),
    },
    orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
  });

  return { data: rates };
};

export const upsertFxRate = async (
  tenantId: string,
  userId: string,
  payload: UpsertFxRatePayload,
) => {
  if (payload.baseCurrency === payload.quoteCurrency) {
    return {
      error: "SAME_CURRENCY" as const,
      message: "baseCurrency and quoteCurrency must be distinct.",
    };
  }

  const effectiveDate = toDateOnly(payload.effectiveDate);

  const rate = await prisma.fxRate.upsert({
    where: {
      tenantId_quoteCurrency_baseCurrency_effectiveDate: {
        tenantId,
        quoteCurrency: payload.quoteCurrency,
        baseCurrency: payload.baseCurrency,
        effectiveDate,
      },
    },
    update: {
      rate: payload.rate,
      source: payload.source,
      createdBy: userId,
    },
    create: {
      tenantId,
      baseCurrency: payload.baseCurrency,
      quoteCurrency: payload.quoteCurrency,
      rate: payload.rate,
      effectiveDate,
      source: payload.source,
      createdBy: userId,
    },
  });

  return { data: rate };
};

/**
 * Generates a consolidated multi-entity financial rollup across the tenant's
 * LegalEntity hierarchy, translating subsidiary functional currencies into the
 * target `reportingCurrency` via locked/active FX rates and ownership %.
 */
export const getConsolidatedFinancialReport = async (
  tenantId: string,
  options?: {
    rootEntityId?: string;
    reportingCurrency?: string;
    asOfDate?: string;
  },
): Promise<
  | { data: ConsolidatedFinancialReportDTO }
  | { error: "ENTITY_NOT_FOUND"; message: string }
> => {
  const asOf = options?.asOfDate ? toDateOnly(options.asOfDate) : new Date();

  const [tenant, entities, projects, ledgerRecords, approvedExpenses, openPOs] =
    await Promise.all([
      prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { baseCurrency: true },
      }),
      prisma.legalEntity.findMany({
        where: { tenantId, deletedAt: null },
        orderBy: [{ code: "asc" }],
      }),
      prisma.project.findMany({
        where: { tenantId, deletedAt: null },
        select: { id: true, legalEntityId: true, currency: true },
      }),
      prisma.financialLedgerRecord.findMany({
        where: { tenantId },
        select: {
          projectId: true,
          legalEntityId: true,
          entryType: true,
          amount: true,
          currency: true,
          baseAmount: true,
          baseCurrency: true,
          fxRate: true,
        },
      }),
      prisma.expense.findMany({
        where: { tenantId, deletedAt: null, status: "approved" },
        select: {
          projectId: true,
          amount: true,
          currency: true,
          baseAmount: true,
          baseCurrency: true,
          fxRate: true,
        },
      }),
      prisma.purchaseOrder.findMany({
        where: {
          tenantId,
          deletedAt: null,
          status: { notIn: ["cancelled", "closed", "rejected"] },
        },
        select: {
          projectId: true,
          totalAmount: true,
          currency: true,
          baseAmount: true,
          baseCurrency: true,
          fxRate: true,
        },
      }),
    ]);

  let targetEntities = entities;
  let defaultReportingCurrency =
    normalizeCurrency(tenant?.baseCurrency) || "USD";

  if (options?.rootEntityId) {
    const rootEntity = entities.find((e) => e.id === options.rootEntityId);
    if (!rootEntity) {
      return {
        error: "ENTITY_NOT_FOUND",
        message: "Root legal entity not found.",
      };
    }
    defaultReportingCurrency =
      normalizeCurrency(rootEntity.baseCurrency) || defaultReportingCurrency;

    // BFS traversal across childEntities
    const includedIds = new Set<string>([rootEntity.id]);
    const queue = [rootEntity.id];
    while (queue.length > 0) {
      const current = queue.shift();
      for (const e of entities) {
        if (e.parentEntityId === current && !includedIds.has(e.id)) {
          includedIds.add(e.id);
          queue.push(e.id);
        }
      }
    }
    targetEntities = entities.filter((e) => includedIds.has(e.id));
  }

  const reportingCurrency =
    normalizeCurrency(options?.reportingCurrency) || defaultReportingCurrency;

  // Map projects -> legalEntityId
  const projectToEntityMap = new Map<string, string | null>();
  const entityProjectCounts = new Map<string, number>();
  let unassignedProjectCount = 0;

  for (const proj of projects) {
    projectToEntityMap.set(proj.id, proj.legalEntityId ?? null);
    if (proj.legalEntityId) {
      entityProjectCounts.set(
        proj.legalEntityId,
        (entityProjectCounts.get(proj.legalEntityId) ?? 0) + 1,
      );
    } else {
      unassignedProjectCount += 1;
    }
  }

  // Resolve FX conversion helper with memoization per pair
  const fxCache = new Map<string, number>();
  const getRateTo = async (fromCur: string, toCur: string): Promise<number> => {
    const f = normalizeCurrency(fromCur) || "USD";
    const t = normalizeCurrency(toCur) || "USD";
    if (f === t) return 1;
    const key = `${f}->${t}`;
    const hit = fxCache.get(key);
    if (hit !== undefined) return hit;
    const { rate } = await lookupFxRate(prisma, {
      tenantId,
      fromCurrency: f,
      toCurrency: t,
      asOfDate: asOf,
    });
    fxCache.set(key, rate);
    return rate;
  };

  // Prefer locked transaction baseAmount when expressed in entity baseCurrency
  const resolveRecordBaseValue = async (
    record: {
      amount: unknown;
      currency: string;
      baseAmount: unknown;
      baseCurrency: string;
    },
    targetCurrency: string,
  ): Promise<MoneyDecimal> => {
    const recBaseCur = normalizeCurrency(record.baseCurrency);
    const recBaseAmt = MoneyDecimal.from(
      record.baseAmount as Parameters<typeof MoneyDecimal.from>[0],
    );
    const recAmt = MoneyDecimal.from(
      record.amount as Parameters<typeof MoneyDecimal.from>[0],
    );

    if (recBaseCur === targetCurrency && !recBaseAmt.isZero()) {
      return recBaseAmt;
    }
    if (recBaseCur && !recBaseAmt.isZero()) {
      const conv = await getRateTo(recBaseCur, targetCurrency);
      return recBaseAmt.times(conv);
    }
    const conv = await getRateTo(record.currency, targetCurrency);
    return recAmt.times(conv);
  };

  interface Accumulator {
    credits: MoneyDecimal;
    debits: MoneyDecimal;
    expenses: MoneyDecimal;
    commitments: MoneyDecimal;
  }
  const makeAcc = (): Accumulator => ({
    credits: MoneyDecimal.zero(),
    debits: MoneyDecimal.zero(),
    expenses: MoneyDecimal.zero(),
    commitments: MoneyDecimal.zero(),
  });

  const entityAccMap = new Map<string, Accumulator>();
  const entityMap = new Map(entities.map((e) => [e.id, e]));
  const unassignedAcc = makeAcc();

  for (const row of ledgerRecords) {
    const entityId =
      row.legalEntityId ?? projectToEntityMap.get(row.projectId) ?? null;
    const entity = entityId ? entityMap.get(entityId) : undefined;
    const targetCurrency =
      normalizeCurrency(entity?.baseCurrency) || reportingCurrency;
    const val = await resolveRecordBaseValue(row, targetCurrency);

    const acc = entity
      ? (entityAccMap.get(entity.id) ?? makeAcc())
      : unassignedAcc;
    if (row.entryType === "CREDIT") {
      acc.credits = acc.credits.plus(val);
    } else {
      acc.debits = acc.debits.plus(val);
    }
    if (entity) entityAccMap.set(entity.id, acc);
  }

  for (const exp of approvedExpenses) {
    const entityId = projectToEntityMap.get(exp.projectId) ?? null;
    const entity = entityId ? entityMap.get(entityId) : undefined;
    const targetCurrency =
      normalizeCurrency(entity?.baseCurrency) || reportingCurrency;
    const val = await resolveRecordBaseValue(exp, targetCurrency);

    const acc = entity
      ? (entityAccMap.get(entity.id) ?? makeAcc())
      : unassignedAcc;
    acc.expenses = acc.expenses.plus(val);
    if (entity) entityAccMap.set(entity.id, acc);
  }

  for (const po of openPOs) {
    const entityId = projectToEntityMap.get(po.projectId) ?? null;
    const entity = entityId ? entityMap.get(entityId) : undefined;
    const targetCurrency =
      normalizeCurrency(entity?.baseCurrency) || reportingCurrency;
    const val = await resolveRecordBaseValue(
      {
        amount: po.totalAmount,
        currency: po.currency,
        baseAmount: po.baseAmount,
        baseCurrency: po.baseCurrency,
      },
      targetCurrency,
    );

    const acc = entity
      ? (entityAccMap.get(entity.id) ?? makeAcc())
      : unassignedAcc;
    acc.commitments = acc.commitments.plus(val);
    if (entity) entityAccMap.set(entity.id, acc);
  }

  let totalCredits = MoneyDecimal.zero();
  let totalDebits = MoneyDecimal.zero();
  let totalNetBalance = MoneyDecimal.zero();
  let totalEffectiveNet = MoneyDecimal.zero();
  let totalApprovedExpenses = MoneyDecimal.zero();
  let totalOpenCommitments = MoneyDecimal.zero();

  const entityRows: ConsolidatedEntityRowDTO[] = [];

  for (const entity of targetEntities) {
    const entityCurrency = normalizeCurrency(entity.baseCurrency) || "USD";
    const fxRateToReporting = await getRateTo(
      entityCurrency,
      reportingCurrency,
    );
    const acc = entityAccMap.get(entity.id) ?? makeAcc();
    const ownershipPct = MoneyDecimal.from(entity.ownershipPercentage);
    const netLocal = acc.credits.minus(acc.debits);

    const consolidatedCredits = acc.credits.times(fxRateToReporting);
    const consolidatedDebits = acc.debits.times(fxRateToReporting);
    const consolidatedNet = netLocal.times(fxRateToReporting);
    const consolidatedExpenses = acc.expenses.times(fxRateToReporting);
    const consolidatedCommitments = acc.commitments.times(fxRateToReporting);
    const effectiveOwnershipNet = consolidatedNet
      .times(ownershipPct)
      .div(100, 2);

    totalCredits = totalCredits.plus(consolidatedCredits);
    totalDebits = totalDebits.plus(consolidatedDebits);
    totalNetBalance = totalNetBalance.plus(consolidatedNet);
    totalEffectiveNet = totalEffectiveNet.plus(effectiveOwnershipNet);
    totalApprovedExpenses = totalApprovedExpenses.plus(consolidatedExpenses);
    totalOpenCommitments = totalOpenCommitments.plus(consolidatedCommitments);

    entityRows.push({
      entityId: entity.id,
      code: entity.code,
      name: entity.name,
      entityType: entity.entityType,
      parentEntityId: entity.parentEntityId,
      ownershipPercentage: ownershipPct.toNumber(2),
      entityBaseCurrency: entityCurrency,
      reportingCurrency,
      fxRateToReporting,
      projectCount: entityProjectCounts.get(entity.id) ?? 0,
      ledgerCreditsBase: acc.credits.toNumber(2),
      ledgerDebitsBase: acc.debits.toNumber(2),
      netLedgerBase: netLocal.toNumber(2),
      approvedExpensesBase: acc.expenses.toNumber(2),
      openCommitmentsBase: acc.commitments.toNumber(2),
      consolidatedNetBalance: consolidatedNet.toNumber(2),
      effectiveOwnershipNetBalance: effectiveOwnershipNet.toNumber(2),
    });
  }

  const unassignedNet = unassignedAcc.credits.minus(unassignedAcc.debits);

  return {
    data: {
      reportingCurrency,
      rootEntityId: options?.rootEntityId ?? null,
      asOfDate: asOf.toISOString(),
      totalCredits: totalCredits.toNumber(2),
      totalDebits: totalDebits.toNumber(2),
      totalNetBalance: totalNetBalance.toNumber(2),
      totalEffectiveOwnershipNetBalance: totalEffectiveNet.toNumber(2),
      totalApprovedExpenses: totalApprovedExpenses.toNumber(2),
      totalOpenCommitments: totalOpenCommitments.toNumber(2),
      entities: entityRows,
      unassignedProjectsSummary: {
        projectCount: unassignedProjectCount,
        netLedgerBase: unassignedNet.toNumber(2),
        approvedExpensesBase: unassignedAcc.expenses.toNumber(2),
      },
    },
  };
};
