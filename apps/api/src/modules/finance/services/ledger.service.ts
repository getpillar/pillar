import { prisma, Prisma } from "@pillar/database";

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

    const [records, totalCount, aggregates] = await Promise.all([
      prisma.financialLedgerRecord.findMany({
        where,
        orderBy: { recordedAt: "desc" },
        take: limit,
        skip: offset,
      }),
      prisma.financialLedgerRecord.count({
        where,
      }),
      // FIN-01: Exclude redundant payment application disbursements from total debits/credits calculation.
      // Payment applications are debited upon approval; disbursements should not double-count expenses.
      prisma.financialLedgerRecord.groupBy({
        by: ["entryType"],
        where: {
          tenantId,
          projectId,
          NOT: {
            AND: [
              { sourceCategory: "PAYMENT_APPLICATION" },
              {
                description: {
                  startsWith: "Payment disbursement for Payment Application",
                },
              },
            ],
          },
        },
        _sum: {
          amount: true,
        },
      }),
    ]);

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
   * Generates a standard CSV string for financial ledger records.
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
    const headers = [
      "Timestamp",
      "Entry Type",
      "Category",
      "Source ID",
      "Description",
      "Amount",
      "Currency",
      "Recorded By",
    ];

    const escapeCsv = (val: unknown): string => {
      if (val === null || val === undefined) return "";
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = records.map((r) => [
      escapeCsv(
        r.recordedAt instanceof Date
          ? r.recordedAt.toISOString()
          : r.recordedAt,
      ),
      escapeCsv(r.entryType),
      escapeCsv(r.sourceCategory),
      escapeCsv(r.sourceId),
      escapeCsv(r.description),
      escapeCsv(
        typeof r.amount === "number"
          ? r.amount.toFixed(2)
          : Number(r.amount).toFixed(2),
      ),
      escapeCsv(r.currency || "USD"),
      escapeCsv(r.recordedBy || "System"),
    ]);

    return [headers.join(","), ...rows.map((row) => row.join(","))].join(
      "\r\n",
    );
  },
};
