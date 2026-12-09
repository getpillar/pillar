import { prisma, Prisma } from "@pillar/database";
import {
  MoneyDecimal,
  formatMoneyFixed,
  type LedgerCurrencyTotalsDTO,
} from "@pillar/shared";
import { formatCsvRow } from "@/common/utils/csv.util.js";
import { runWithDbTimeout } from "@/common/utils/db-timeout.util.js";
import {
  assertOpenAccountingPeriod,
  resolveTransactionFxSnapshot,
  type PeriodCheckDbClient,
} from "@/modules/finance/domain/accounting-period.rules.js";

const LEDGER_EXPORT_BATCH_SIZE = 500;
const LEDGER_EXPORT_MAX_ROWS = 10_000;
const LEDGER_CSV_HEADERS = [
  "Timestamp",
  "Entry Type",
  "Category",
  "Source ID",
  "Description",
  "Amount",
  "Currency",
  "Recorded By",
];

function normalizeCurrencyCode(currency?: string | null): string | undefined {
  if (!currency) return undefined;
  const trimmed = currency.trim().toUpperCase();
  return trimmed.length > 0 ? trimmed : undefined;
}

async function resolveProjectCurrency(
  tx: {
    project?: {
      findFirst?: (args: {
        where: { id: string; tenantId: string };
        select: { currency: true };
      }) => Promise<{ currency?: string | null } | null>;
    };
  },
  tenantId: string,
  projectId: string,
): Promise<string> {
  if (typeof tx.project?.findFirst !== "function") {
    return "USD";
  }
  const project = await tx.project.findFirst({
    where: { id: projectId, tenantId },
    select: { currency: true },
  });
  return normalizeCurrencyCode(project?.currency) || "USD";
}

function buildProjectLedgerWhere(
  tenantId: string,
  projectId: string,
  options?: GetProjectLedgerOptions,
): Prisma.FinancialLedgerRecordWhereInput {
  const where: Prisma.FinancialLedgerRecordWhereInput = {
    tenantId,
    projectId,
  };

  const normalizedCurrency = normalizeCurrencyCode(options?.currency);
  if (normalizedCurrency) {
    where.currency = normalizedCurrency;
  }

  if (options?.entryType) {
    where.entryType = options.entryType;
  }

  if (options?.sourceCategory) {
    where.sourceCategory = options.sourceCategory;
  }

  if (options?.startDate || options?.endDate) {
    where.recordedAt = {};
    if (options.startDate) {
      where.recordedAt.gte = new Date(options.startDate);
    }
    if (options.endDate) {
      where.recordedAt.lte = new Date(options.endDate);
    }
  }

  if (options?.search) {
    const query = options.search.trim();
    if (query) {
      where.OR = [
        { description: { contains: query, mode: "insensitive" } },
        { sourceId: { contains: query, mode: "insensitive" } },
        { recordedBy: { contains: query, mode: "insensitive" } },
      ];
    }
  }

  return where;
}

function formatLedgerCsvRecord(record: {
  recordedAt: Date;
  entryType: string;
  sourceCategory: string;
  sourceId: string;
  description: string;
  amount: Prisma.Decimal | number;
  currency: string;
  recordedBy?: string | null;
}): string {
  return formatCsvRow([
    record.recordedAt instanceof Date
      ? record.recordedAt.toISOString()
      : record.recordedAt,
    record.entryType,
    record.sourceCategory,
    record.sourceId,
    record.description,
    formatMoneyFixed(record.amount, 2),
    record.currency || "USD",
    record.recordedBy || "System",
  ]);
}

export interface RecordLedgerEntryParams {
  tenantId: string;
  projectId: string;
  amount: number | Prisma.Decimal;
  currency?: string;
  entryType: "CREDIT" | "DEBIT";
  sourceCategory:
    | "EXPENSE"
    | "PAYMENT_APPLICATION"
    | "PURCHASE_ORDER"
    | "CHECK_RUN"
    | "CHANGE_ORDER"
    | "RETAINAGE"
    | "MANUAL_ADJUSTMENT";
  sourceId: string;
  description: string;
  metadata?: Prisma.InputJsonValue;
  recordedBy?: string;
  postingDate?: Date | string;
  fxRate?: number;
}

export interface GetProjectLedgerOptions {
  limit?: number;
  offset?: number;
  currency?: string;
  entryType?: string;
  sourceCategory?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
}

/**
 * Service to manage the immutable financial ledger.
 */
export const ledgerService = {
  /**
   * Records a new immutable entry in the financial ledger.
   * Allows passing an external transaction client (tx) if part of a broader transaction.
   */
  async recordEntry(
    params: RecordLedgerEntryParams,
    tx: Omit<
      Prisma.TransactionClient,
      "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends"
    > = prisma,
  ) {
    const periodDb = tx as unknown as PeriodCheckDbClient;
    const fxSnapshot = await resolveTransactionFxSnapshot(periodDb, {
      tenantId: params.tenantId,
      amount: params.amount,
      currency: params.currency,
      projectId: params.projectId,
      postingDate: params.postingDate,
      explicitFxRate: params.fxRate,
    });

    await assertOpenAccountingPeriod(periodDb, {
      tenantId: params.tenantId,
      postingDate: params.postingDate,
      legalEntityId: fxSnapshot.legalEntityId,
    });

    return tx.financialLedgerRecord.create({
      data: {
        tenantId: params.tenantId,
        projectId: params.projectId,
        legalEntityId: fxSnapshot.legalEntityId,
        amount: MoneyDecimal.from(params.amount).toNumber(2),
        currency: fxSnapshot.currency,
        baseCurrency: fxSnapshot.baseCurrency,
        fxRate: fxSnapshot.fxRate,
        baseAmount: fxSnapshot.baseAmount,
        entryType: params.entryType,
        sourceCategory: params.sourceCategory,
        sourceId: params.sourceId,
        description: params.description,
        metadata: params.metadata || Prisma.JsonNull,
        recordedBy: params.recordedBy,
      },
    });
  },

  /**
   * Records multiple immutable entries in the financial ledger in a single batch operation.
   * Allows passing an external transaction client (tx) if part of a broader transaction.
   */
  async recordEntries(
    entries: RecordLedgerEntryParams[],
    tx: Omit<
      Prisma.TransactionClient,
      "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends"
    > = prisma,
  ) {
    if (entries.length === 0) return { count: 0 };

    const missingCurrencyPairs = new Map<
      string,
      { tenantId: string; projectId: string }
    >();
    for (const entry of entries) {
      if (!normalizeCurrencyCode(entry.currency)) {
        missingCurrencyPairs.set(`${entry.tenantId}:${entry.projectId}`, {
          tenantId: entry.tenantId,
          projectId: entry.projectId,
        });
      }
    }

    const projectCurrencyMap = new Map<string, string>();
    if (missingCurrencyPairs.size > 0) {
      const txWithProject = tx as unknown as {
        project?: {
          findMany?: (args: {
            where: { id: { in: string[] } };
            select: { id: true; tenantId: true; currency: true };
          }) => Promise<
            Array<{ id: string; tenantId: string; currency: string | null }>
          >;
        };
      };
      if (typeof txWithProject.project?.findMany === "function") {
        const projectIds = Array.from(
          new Set(
            Array.from(missingCurrencyPairs.values()).map((p) => p.projectId),
          ),
        );
        const projects = await txWithProject.project.findMany({
          where: { id: { in: projectIds } },
          select: { id: true, tenantId: true, currency: true },
        });
        for (const p of projects) {
          projectCurrencyMap.set(
            `${p.tenantId}:${p.id}`,
            normalizeCurrencyCode(p.currency) || "USD",
          );
        }
      }
    }

    const periodDb = tx as unknown as PeriodCheckDbClient;
    const preparedRows = await Promise.all(
      entries.map(async (params) => {
        const fxSnapshot = await resolveTransactionFxSnapshot(periodDb, {
          tenantId: params.tenantId,
          amount: params.amount,
          currency: params.currency,
          projectId: params.projectId,
          postingDate: params.postingDate,
          explicitFxRate: params.fxRate,
        });
        await assertOpenAccountingPeriod(periodDb, {
          tenantId: params.tenantId,
          postingDate: params.postingDate,
          legalEntityId: fxSnapshot.legalEntityId,
        });

        return {
          tenantId: params.tenantId,
          projectId: params.projectId,
          legalEntityId: fxSnapshot.legalEntityId,
          amount: MoneyDecimal.from(params.amount).toNumber(2),
          currency:
            fxSnapshot.currency ||
            projectCurrencyMap.get(`${params.tenantId}:${params.projectId}`) ||
            "USD",
          baseCurrency: fxSnapshot.baseCurrency,
          fxRate: fxSnapshot.fxRate,
          baseAmount: fxSnapshot.baseAmount,
          entryType: params.entryType,
          sourceCategory: params.sourceCategory,
          sourceId: params.sourceId,
          description: params.description,
          metadata: params.metadata || Prisma.JsonNull,
          recordedBy: params.recordedBy,
        };
      }),
    );

    return tx.financialLedgerRecord.createMany({
      data: preparedRows,
    });
  },

  /**
   * Fetches the ledger history for a specific project with optional filtering and search.
   */
  async getProjectLedger(
    tenantId: string,
    projectId: string,
    options?: GetProjectLedgerOptions,
  ) {
    const limit = options?.limit || 50;
    const offset = options?.offset || 0;
    const normalizedCurrency = normalizeCurrencyCode(options?.currency);

    const where = buildProjectLedgerWhere(tenantId, projectId, options);

    const [records, totalCount, aggregates] = await runWithDbTimeout(
      15000,
      (db) =>
        Promise.all([
          db.financialLedgerRecord.findMany({
            where,
            orderBy: { recordedAt: "desc" },
            take: limit,
            skip: offset,
          }),
          db.financialLedgerRecord.count({
            where,
          }),
          // FIN-01: Group strictly by (entryType, currency) so mixed currencies are never summed blindly,
          // and exclude redundant payment application disbursements from total debits/credits.
          db.financialLedgerRecord.groupBy({
            by: ["entryType", "currency"],
            where: {
              tenantId,
              projectId,
              ...(normalizedCurrency ? { currency: normalizedCurrency } : {}),
              NOT: {
                AND: [
                  { sourceCategory: "PAYMENT_APPLICATION" },
                  {
                    description: {
                      startsWith:
                        "Payment disbursement for Payment Application",
                    },
                  },
                ],
              },
            },
            _sum: {
              amount: true,
            },
          }),
        ]),
    );

    const currencyAcc = new Map<
      string,
      { credits: MoneyDecimal; debits: MoneyDecimal }
    >();

    for (const row of aggregates as Array<{
      entryType: string;
      currency?: string | null;
      _sum: { amount: Prisma.Decimal | number | null };
    }>) {
      const rowCurrency =
        normalizeCurrencyCode(row.currency) || normalizedCurrency || "USD";
      let bucket = currencyAcc.get(rowCurrency);
      if (!bucket) {
        bucket = { credits: MoneyDecimal.zero(), debits: MoneyDecimal.zero() };
        currencyAcc.set(rowCurrency, bucket);
      }
      const amt = MoneyDecimal.from(row._sum.amount);
      if (row.entryType === "CREDIT") {
        bucket.credits = bucket.credits.plus(amt);
      } else if (row.entryType === "DEBIT") {
        bucket.debits = bucket.debits.plus(amt);
      }
    }

    const totalsByCurrency: LedgerCurrencyTotalsDTO[] = Array.from(
      currencyAcc.entries(),
    )
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([curr, bucket]) => {
        const credits = bucket.credits.round(2);
        const debits = bucket.debits.round(2);
        const net = credits.minus(debits).round(2);
        return {
          currency: curr,
          totalCredits: credits.toNumber(2),
          totalDebits: debits.toNumber(2),
          balance: net.toNumber(2),
        };
      });

    if (totalsByCurrency.length === 0) {
      const fallbackCurrency =
        normalizedCurrency ||
        (await resolveProjectCurrency(prisma, tenantId, projectId));
      return {
        records,
        totalCount,
        currency: fallbackCurrency,
        hasMixedCurrencies: false,
        totalsByCurrency,
        balance: 0,
        totalCredits: 0,
        totalDebits: 0,
      };
    }

    if (totalsByCurrency.length === 1) {
      const single = totalsByCurrency[0]!;
      return {
        records,
        totalCount,
        currency: single.currency,
        hasMixedCurrencies: false,
        totalsByCurrency,
        balance: single.balance,
        totalCredits: single.totalCredits,
        totalDebits: single.totalDebits,
      };
    }

    return {
      records,
      totalCount,
      currency: "MIXED",
      hasMixedCurrencies: true,
      totalsByCurrency,
      balance: null,
      totalCredits: null,
      totalDebits: null,
    };
  },

  /**
   * Streams financial ledger records as RFC 4180 / CWE-1236 injection-safe CSV chunks
   * in bounded cursor batches without running redundant count/aggregate queries or buffering
   * thousands of rows in memory.
   */
  async *streamProjectLedgerCsv(
    tenantId: string,
    projectId: string,
    options?: GetProjectLedgerOptions,
  ): AsyncGenerator<string> {
    yield `${LEDGER_CSV_HEADERS.join(",")}\r\n`;

    const where = buildProjectLedgerWhere(tenantId, projectId, options);
    const maxRows = Math.min(
      options?.limit && options.limit > 0
        ? options.limit
        : LEDGER_EXPORT_MAX_ROWS,
      LEDGER_EXPORT_MAX_ROWS,
    );

    let cursorId: string | undefined;
    let exportedRows = 0;

    while (exportedRows < maxRows) {
      const takeCount = Math.min(
        LEDGER_EXPORT_BATCH_SIZE,
        maxRows - exportedRows,
      );

      const batch = await runWithDbTimeout(15000, (db) =>
        db.financialLedgerRecord.findMany({
          where,
          orderBy: [{ recordedAt: "desc" }, { id: "desc" }],
          take: takeCount,
          ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
        }),
      );

      if (batch.length === 0) {
        break;
      }

      const lines = batch.map((r) => formatLedgerCsvRecord(r));
      yield `${lines.join("\r\n")}\r\n`;

      exportedRows += batch.length;
      cursorId = batch[batch.length - 1]?.id;

      if (batch.length < takeCount) {
        break;
      }
    }
  },

  /**
   * Generates an RFC 4180 / CWE-1236 injection-safe CSV string for financial ledger records.
   */
  generateCsv(
    records: Array<{
      recordedAt: Date;
      entryType: string;
      sourceCategory: string;
      sourceId: string;
      description: string;
      amount: Prisma.Decimal | number;
      currency: string;
      recordedBy?: string | null;
    }>,
  ): string {
    const rows = records.map((r) => formatLedgerCsvRecord(r));
    return [LEDGER_CSV_HEADERS.join(","), ...rows].join("\r\n");
  },
};
