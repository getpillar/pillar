import { prisma, Prisma } from "@pillar/database";
import { formatCsvRow } from "@/common/utils/csv.util.js";
import { runWithDbTimeout } from "@/common/utils/db-timeout.util.js";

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

function buildProjectLedgerWhere(
  tenantId: string,
  projectId: string,
  options?: GetProjectLedgerOptions,
): Prisma.FinancialLedgerRecordWhereInput {
  const where: Prisma.FinancialLedgerRecordWhereInput = {
    tenantId,
    projectId,
  };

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
    typeof record.amount === "number"
      ? record.amount.toFixed(2)
      : Number(record.amount).toFixed(2),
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
}

export interface GetProjectLedgerOptions {
  limit?: number;
  offset?: number;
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
    return tx.financialLedgerRecord.create({
      data: {
        tenantId: params.tenantId,
        projectId: params.projectId,
        amount: params.amount,
        currency: params.currency || "USD",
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

    return tx.financialLedgerRecord.createMany({
      data: entries.map((params) => ({
        tenantId: params.tenantId,
        projectId: params.projectId,
        amount: params.amount,
        currency: params.currency || "USD",
        entryType: params.entryType,
        sourceCategory: params.sourceCategory,
        sourceId: params.sourceId,
        description: params.description,
        metadata: params.metadata || Prisma.JsonNull,
        recordedBy: params.recordedBy,
      })),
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
          // FIN-01: Exclude redundant payment application disbursements from total debits/credits calculation.
          // Payment applications are debited upon approval; disbursements should not double-count expenses.
          db.financialLedgerRecord.groupBy({
            by: ["entryType"],
            where: {
              tenantId,
              projectId,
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

    const totalCredits =
      aggregates
        .find(
          (a: { entryType: string; _sum: { amount: Prisma.Decimal | null } }) =>
            a.entryType === "CREDIT",
        )
        ?._sum.amount?.toNumber() || 0;
    const totalDebits =
      aggregates
        .find(
          (a: { entryType: string; _sum: { amount: Prisma.Decimal | null } }) =>
            a.entryType === "DEBIT",
        )
        ?._sum.amount?.toNumber() || 0;

    const balance = totalCredits - totalDebits;

    return {
      records,
      totalCount,
      balance,
      totalCredits,
      totalDebits,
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
