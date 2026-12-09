import { MoneyDecimal, type DecimalInput } from "@pillar/shared";
import { AppError } from "@/common/errors.js";

export class ClosedPeriodError extends AppError {
  constructor(
    message: string,
    public readonly periodId: string,
    public readonly periodName: string,
    public readonly periodStatus: string,
  ) {
    super(409, "ACCOUNTING_PERIOD_CLOSED", message);
    this.name = "ClosedPeriodError";
  }
}

export interface PeriodCheckDbClient {
  accountingPeriod?: {
    findFirst?: (args: {
      where: Record<string, unknown>;
      orderBy?: Record<string, unknown>;
      select?: Record<string, boolean>;
    }) => Promise<{
      id: string;
      name: string;
      status: string;
      legalEntityId?: string | null;
    } | null>;
  };
  project?: {
    findFirst?: (args: {
      where: Record<string, unknown>;
      select?: Record<string, unknown>;
    }) => Promise<{
      currency?: string | null;
      legalEntityId?: string | null;
      legalEntity?: { baseCurrency?: string | null } | null;
    } | null>;
  };
  tenant?: {
    findUnique?: (args: {
      where: { id: string };
      select?: { baseCurrency?: boolean };
    }) => Promise<{ baseCurrency?: string | null } | null>;
  };
  fxRate?: {
    findFirst?: (args: {
      where: Record<string, unknown>;
      orderBy?: Record<string, unknown>;
      select?: Record<string, boolean>;
    }) => Promise<{ rate?: DecimalInput } | null>;
  };
}

export function normalizeCurrency(code?: string | null): string | undefined {
  if (!code) return undefined;
  const trimmed = code.trim().toUpperCase();
  return trimmed.length === 3 ? trimmed : undefined;
}

function toUtcDateOnly(dateInput?: Date | string | null): Date {
  const parsed = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(parsed.getTime())) {
    const now = new Date();
    return new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
  }
  return new Date(
    Date.UTC(
      parsed.getUTCFullYear(),
      parsed.getUTCMonth(),
      parsed.getUTCDate(),
    ),
  );
}

/**
 * Checks whether a financial posting date falls inside any `soft_closed` or
 * `hard_closed` accounting period for the tenant (and optional SPV/entity).
 */
export async function checkOpenAccountingPeriod(
  db: PeriodCheckDbClient,
  params: {
    tenantId: string;
    postingDate?: Date | string | null;
    legalEntityId?: string | null;
  },
): Promise<
  | { open: true }
  | {
      open: false;
      period: { id: string; name: string; status: string };
      message: string;
    }
> {
  if (
    !db.accountingPeriod ||
    typeof db.accountingPeriod.findFirst !== "function"
  ) {
    return { open: true };
  }

  const targetDate = toUtcDateOnly(params.postingDate);
  const entityFilter = params.legalEntityId
    ? { OR: [{ legalEntityId: null }, { legalEntityId: params.legalEntityId }] }
    : { legalEntityId: null };

  const closedPeriod = await db.accountingPeriod.findFirst({
    where: {
      tenantId: params.tenantId,
      deletedAt: null,
      status: { in: ["soft_closed", "hard_closed"] },
      startDate: { lte: targetDate },
      endDate: { gte: targetDate },
      ...entityFilter,
    },
    orderBy: { closedAt: "desc" },
    select: {
      id: true,
      name: true,
      status: true,
      legalEntityId: true,
    },
  });

  if (!closedPeriod) {
    return { open: true };
  }

  return {
    open: false,
    period: {
      id: closedPeriod.id,
      name: closedPeriod.name,
      status: closedPeriod.status,
    },
    message: `Cannot post financial transaction on ${targetDate.toISOString().slice(0, 10)}: accounting period "${closedPeriod.name}" is ${closedPeriod.status}.`,
  };
}

export async function assertOpenAccountingPeriod(
  db: PeriodCheckDbClient,
  params: {
    tenantId: string;
    postingDate?: Date | string | null;
    legalEntityId?: string | null;
  },
): Promise<void> {
  const check = await checkOpenAccountingPeriod(db, params);
  if (!check.open) {
    throw new ClosedPeriodError(
      check.message,
      check.period.id,
      check.period.name,
      check.period.status,
    );
  }
}

/**
 * Looks up the conversion multiplier `rate` from `fromCurrency` -> `toCurrency`
 * on or before `asOfDate` using exact `MoneyDecimal` arithmetic (including inverse pairs).
 */
export async function lookupFxRate(
  db: PeriodCheckDbClient,
  params: {
    tenantId: string;
    fromCurrency: string;
    toCurrency: string;
    asOfDate?: Date | string | null;
  },
): Promise<{ rate: number; found: boolean }> {
  const from = normalizeCurrency(params.fromCurrency) || "USD";
  const to = normalizeCurrency(params.toCurrency) || "USD";

  if (from === to) {
    return { rate: 1, found: true };
  }

  if (!db.fxRate || typeof db.fxRate.findFirst !== "function") {
    return { rate: 1, found: false };
  }

  const effectiveOn = toUtcDateOnly(params.asOfDate);

  // Direct pair: 1 fromCurrency = rate toCurrency
  const direct = await db.fxRate.findFirst({
    where: {
      tenantId: params.tenantId,
      quoteCurrency: from,
      baseCurrency: to,
      effectiveDate: { lte: effectiveOn },
    },
    orderBy: { effectiveDate: "desc" },
    select: { rate: true },
  });

  if (direct?.rate !== undefined && direct?.rate !== null) {
    return {
      rate: MoneyDecimal.from(direct.rate).toNumber(8),
      found: true,
    };
  }

  // Inverse pair: 1 toCurrency = rate fromCurrency => 1 / rate
  const inverse = await db.fxRate.findFirst({
    where: {
      tenantId: params.tenantId,
      quoteCurrency: to,
      baseCurrency: from,
      effectiveDate: { lte: effectiveOn },
    },
    orderBy: { effectiveDate: "desc" },
    select: { rate: true },
  });

  if (inverse?.rate !== undefined && inverse?.rate !== null) {
    const invDec = MoneyDecimal.from(inverse.rate);
    if (!invDec.isZero()) {
      return {
        rate: MoneyDecimal.from(1).div(invDec, 8).toNumber(8),
        found: true,
      };
    }
  }

  return { rate: 1, found: false };
}

export async function resolveTransactionFxSnapshot(
  db: PeriodCheckDbClient,
  params: {
    tenantId: string;
    amount: DecimalInput;
    currency?: string | null;
    projectId?: string | null;
    legalEntityId?: string | null;
    postingDate?: Date | string | null;
    explicitFxRate?: number | null;
  },
): Promise<{
  legalEntityId: string | null;
  currency: string;
  baseCurrency: string;
  fxRate: number;
  baseAmount: number;
}> {
  let resolvedEntityId: string | null = params.legalEntityId ?? null;
  let projectCurrency: string | undefined;
  let entityBaseCurrency: string | undefined;

  if (params.projectId && typeof db.project?.findFirst === "function") {
    const proj = await db.project.findFirst({
      where: { id: params.projectId, tenantId: params.tenantId },
      select: {
        currency: true,
        legalEntityId: true,
        legalEntity: { select: { baseCurrency: true } },
      },
    });
    if (proj) {
      projectCurrency = normalizeCurrency(proj.currency);
      if (!resolvedEntityId && proj.legalEntityId) {
        resolvedEntityId = proj.legalEntityId;
      }
      entityBaseCurrency = normalizeCurrency(proj.legalEntity?.baseCurrency);
    }
  }

  let tenantBaseCurrency: string | undefined;
  if (!entityBaseCurrency && typeof db.tenant?.findUnique === "function") {
    const tenant = await db.tenant.findUnique({
      where: { id: params.tenantId },
      select: { baseCurrency: true },
    });
    tenantBaseCurrency = normalizeCurrency(tenant?.baseCurrency);
  }

  const txCurrency =
    normalizeCurrency(params.currency) ||
    projectCurrency ||
    entityBaseCurrency ||
    tenantBaseCurrency ||
    "USD";

  const baseCurrency =
    entityBaseCurrency || tenantBaseCurrency || projectCurrency || txCurrency;

  let fxRate = 1;
  if (
    typeof params.explicitFxRate === "number" &&
    Number.isFinite(params.explicitFxRate) &&
    params.explicitFxRate > 0
  ) {
    fxRate = MoneyDecimal.from(params.explicitFxRate).toNumber(8);
  } else if (txCurrency !== baseCurrency) {
    const lookup = await lookupFxRate(db, {
      tenantId: params.tenantId,
      fromCurrency: txCurrency,
      toCurrency: baseCurrency,
      asOfDate: params.postingDate,
    });
    fxRate = lookup.rate;
  }

  const baseAmount = MoneyDecimal.from(params.amount).times(fxRate).toNumber(2);

  return {
    legalEntityId: resolvedEntityId,
    currency: txCurrency,
    baseCurrency,
    fxRate,
    baseAmount,
  };
}
