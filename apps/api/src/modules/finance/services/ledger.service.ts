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
    | "RETAINAGE";
  sourceId: string;
  description: string;
  metadata?: Prisma.InputJsonValue;
  recordedBy?: string;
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
   * Fetches the ledger history for a specific project.
   */
  async getProjectLedger(
    tenantId: string,
    projectId: string,
    options?: {
      limit?: number;
      offset?: number;
    },
  ) {
    const limit = options?.limit || 50;
    const offset = options?.offset || 0;

    const [records, totalCount] = await Promise.all([
      prisma.financialLedgerRecord.findMany({
        where: { tenantId, projectId },
        orderBy: { recordedAt: "desc" },
        take: limit,
        skip: offset,
      }),
      prisma.financialLedgerRecord.count({
        where: { tenantId, projectId },
      }),
    ]);

    // Calculate current running balance on the fly
    // A positive balance could mean remaining budget, while credits are budget and debits are actuals.
    // For now, we just aggregate the totals.
    const aggregates = await prisma.financialLedgerRecord.groupBy({
      by: ["entryType"],
      where: { tenantId, projectId },
      _sum: {
        amount: true,
      },
    });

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
};
