import { runInTransaction, prisma } from "@pillar/database";
import {
  MoneyDecimal,
  sumMoney,
  toMoneyNumber,
  type DecimalInput,
} from "@pillar/shared";
import { generateSequence } from "@/common/utils/sequence.util.js";
import { reportsQueue } from "@/common/queues.js";
import { ledgerService } from "@/modules/finance/services/ledger.service.js";
import { checkSegregationOfDuties } from "@/common/services/financial-controls.service.js";
import {
  evaluateOrAdvanceApprovalMatrix,
  type ApprovalMatrixDbClient,
} from "@/common/services/approval-matrix.service.js";
import {
  resolveRestrictedProjectIds,
  type ProjectAccessScope,
} from "@/plugins/rbac.plugin.js";
import {
  checkOpenAccountingPeriod,
  resolveTransactionFxSnapshot,
  type PeriodCheckDbClient,
} from "@/modules/finance/domain/accounting-period.rules.js";

/**
 * Resolves the distinct project IDs referenced by check run items via their source records.
 */
async function resolveCheckRunSourceProjectsMap(
  tenantId: string,
  items: Array<{ sourceType?: string | null; sourceId?: string | null }>,
): Promise<Map<string, string>> {
  const sourceProjectMap = new Map<string, string>();
  const poIds: string[] = [];
  const expenseIds: string[] = [];
  const payAppIds: string[] = [];
  const perDiemIds: string[] = [];
  const retainageReleaseIds: string[] = [];

  for (const item of items) {
    if (!item.sourceId || !item.sourceType) continue;
    if (item.sourceType === "purchase_order") poIds.push(item.sourceId);
    else if (item.sourceType === "expense") expenseIds.push(item.sourceId);
    else if (item.sourceType === "payment_application")
      payAppIds.push(item.sourceId);
    else if (item.sourceType === "per_diem") perDiemIds.push(item.sourceId);
    else if (item.sourceType === "retainage_release")
      retainageReleaseIds.push(item.sourceId);
  }

  const [pos, expenses, payApps, perDiems, releases] = await Promise.all([
    poIds.length > 0
      ? prisma.purchaseOrder.findMany({
          where: { id: { in: poIds }, tenantId, deletedAt: null },
          select: { id: true, projectId: true },
        })
      : [],
    expenseIds.length > 0
      ? prisma.expense.findMany({
          where: { id: { in: expenseIds }, tenantId, deletedAt: null },
          select: { id: true, projectId: true },
        })
      : [],
    payAppIds.length > 0
      ? prisma.paymentApplication.findMany({
          where: { id: { in: payAppIds }, tenantId, deletedAt: null },
          select: { id: true, projectId: true },
        })
      : [],
    perDiemIds.length > 0
      ? prisma.perDiemRecord.findMany({
          where: { id: { in: perDiemIds }, tenantId, deletedAt: null },
          select: { id: true, projectId: true },
        })
      : [],
    retainageReleaseIds.length > 0
      ? prisma.retainageRelease.findMany({
          where: {
            id: { in: retainageReleaseIds },
            deletedAt: null,
            retainageRecord: { tenantId, deletedAt: null },
          },
          select: {
            id: true,
            retainageRecord: { select: { projectId: true } },
          },
        })
      : [],
  ]);

  for (const p of pos)
    sourceProjectMap.set(`purchase_order:${p.id}`, p.projectId);
  for (const e of expenses)
    sourceProjectMap.set(`expense:${e.id}`, e.projectId);
  for (const pa of payApps)
    sourceProjectMap.set(`payment_application:${pa.id}`, pa.projectId);
  for (const pd of perDiems)
    sourceProjectMap.set(`per_diem:${pd.id}`, pd.projectId);
  for (const rr of releases) {
    if (rr.retainageRecord?.projectId) {
      sourceProjectMap.set(
        `retainage_release:${rr.id}`,
        rr.retainageRecord.projectId,
      );
    }
  }

  return sourceProjectMap;
}

function areCheckRunItemsWithinScope(
  items: Array<{ sourceType?: string | null; sourceId?: string | null }>,
  createdBy: string,
  allowedSet: Set<string>,
  sourceProjectMap: Map<string, string>,
  userId?: string,
): boolean {
  if (items.length === 0) {
    return Boolean(userId && createdBy === userId);
  }
  let hasScopedProjectItem = false;
  for (const item of items) {
    if (!item.sourceType || !item.sourceId) continue;
    const pid = sourceProjectMap.get(`${item.sourceType}:${item.sourceId}`);
    if (pid) {
      hasScopedProjectItem = true;
      if (!allowedSet.has(pid)) {
        return false;
      }
    }
  }
  return hasScopedProjectItem || Boolean(userId && createdBy === userId);
}

export const getCheckRuns = async (
  tenantId: string,
  options?: { page?: number; limit?: number },
  accessScope?: ProjectAccessScope,
) => {
  const page = Math.max(1, options?.page ?? 1);
  const limit = Math.min(100, Math.max(1, options?.limit ?? 50));
  const skip =
    options?.page !== undefined || options?.limit !== undefined
      ? (page - 1) * limit
      : undefined;

  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );

  if (allowedProjectIds === undefined) {
    const runs = await prisma.checkRun.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { createdAt: "desc" },
      include: {
        _count: {
          select: {
            items: {
              where: { deletedAt: null },
            },
          },
        },
      },
      take: limit,
      ...(skip !== undefined && { skip }),
    });

    return { data: runs };
  }

  const runs = await prisma.checkRun.findMany({
    where: { tenantId, deletedAt: null },
    orderBy: { createdAt: "desc" },
    include: {
      items: {
        where: { deletedAt: null },
        select: { sourceType: true, sourceId: true },
      },
      _count: {
        select: {
          items: {
            where: { deletedAt: null },
          },
        },
      },
    },
    take: limit,
    ...(skip !== undefined && { skip }),
  });

  const allItems = runs.flatMap((r) => r.items);
  const sourceProjectMap = await resolveCheckRunSourceProjectsMap(
    tenantId,
    allItems,
  );
  const allowedSet = new Set(allowedProjectIds);

  const filteredRuns = runs
    .filter((run) =>
      areCheckRunItemsWithinScope(
        run.items,
        run.createdBy,
        allowedSet,
        sourceProjectMap,
        accessScope?.userId,
      ),
    )
    .map(({ items: _items, ...run }) => run);

  return { data: filteredRuns };
};

export const getCheckRunById = async (
  id: string,
  tenantId: string,
  accessScope?: ProjectAccessScope,
) => {
  const run = await prisma.checkRun.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: { items: { where: { deletedAt: null } } },
  });

  if (!run) {
    return { error: "NOT_FOUND" as const };
  }

  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );
  if (allowedProjectIds !== undefined) {
    const sourceProjectMap = await resolveCheckRunSourceProjectsMap(
      tenantId,
      run.items,
    );
    const allowedSet = new Set(allowedProjectIds);
    if (
      !areCheckRunItemsWithinScope(
        run.items,
        run.createdBy,
        allowedSet,
        sourceProjectMap,
        accessScope?.userId,
      )
    ) {
      return { error: "FORBIDDEN" as const };
    }
  }

  return { data: run };
};

export const createCheckRun = async (params: {
  tenantId: string;
  userId: string;
  title: string;
  runDate: string;
  paymentMethod?: string;
  bankAccount?: string;
  notes?: string;
  [key: string]: unknown;
}) => {
  const { tenantId, userId } = params;

  const periodDb = prisma as unknown as PeriodCheckDbClient;
  const periodCheck = await checkOpenAccountingPeriod(periodDb, {
    tenantId,
    postingDate: params.runDate,
  });
  if (!periodCheck.open) {
    return {
      error: "CLOSED_PERIOD" as const,
      message: periodCheck.message,
    };
  }

  // Single-active-draft constraint: Check if a draft check run already exists for this tenant
  const existingDraft = await prisma.checkRun.findFirst({
    where: {
      tenantId,
      status: "draft",
      deletedAt: null,
    },
  });

  if (existingDraft) {
    return {
      error: "ACTIVE_DRAFT_EXISTS" as const,
      message: `An active draft check run (${existingDraft.runNumber}) already exists for this organization. Please review, approve, or void it before creating a new one.`,
    };
  }

  try {
    const run = await runInTransaction(async (tx) => {
      // Concurrency check within transaction
      const draftInTx = await tx.checkRun.findFirst({
        where: {
          tenantId,
          status: "draft",
          deletedAt: null,
        },
      });

      if (draftInTx) {
        throw new Error("ACTIVE_DRAFT_EXISTS");
      }

      const year = new Date().getFullYear();
      const runNumber = await generateSequence(
        tx,
        tenantId,
        `CHECK_RUN_${year}`,
        `CR-${year}`,
        3,
      );

      const fxSnapshot = await resolveTransactionFxSnapshot(
        tx as unknown as PeriodCheckDbClient,
        {
          tenantId,
          amount: 0,
          currency:
            typeof params.currency === "string" ? params.currency : undefined,
          postingDate: params.runDate,
        },
      );

      return tx.checkRun.create({
        data: {
          tenantId,
          runNumber,
          title: params.title,
          runDate: new Date(params.runDate),
          paymentMethod: params.paymentMethod,
          bankAccount: params.bankAccount,
          currency: fxSnapshot.currency,
          baseCurrency: fxSnapshot.baseCurrency,
          fxRate: fxSnapshot.fxRate,
          baseAmount: 0,
          notes: params.notes,
          createdBy: userId,
        },
      });
    });

    return { data: run };
  } catch (error) {
    if (error instanceof Error && error.message === "ACTIVE_DRAFT_EXISTS") {
      return {
        error: "ACTIVE_DRAFT_EXISTS" as const,
        message:
          "An active draft check run already exists for this organization.",
      };
    }
    throw error;
  }
};

export const addCheckRunItem = async (
  checkRunId: string,
  tenantId: string,
  data: Record<string, unknown>,
) => {
  try {
    return await runInTransaction(async (tx) => {
      if (typeof tx.$queryRaw === "function") {
        await tx.$queryRaw`
          SELECT id FROM "check_runs"
          WHERE id = ${checkRunId} AND "tenantId" = ${tenantId} AND "deletedAt" IS NULL
          FOR UPDATE
        `;
      }

      const run = await tx.checkRun.findFirst({
        where: { id: checkRunId, tenantId, deletedAt: null },
      });
      if (!run) {
        return { error: "NOT_FOUND" as const };
      }

      if (run.status !== "draft") {
        return {
          error: "INVALID_STATE" as const,
          message: `Cannot add items to a check run in '${run.status}' status. Only draft check runs can be modified.`,
        };
      }

      const itemAmount = toMoneyNumber(data.amount as DecimalInput, 2);
      const newItem = await tx.checkRunItem.create({
        data: {
          checkRunId: checkRunId,
          tenantId: tenantId,
          payeeType: String(data.payeeType),
          payeeId: String(data.payeeId),
          payeeName: String(data.payeeName),
          amount: itemAmount,
          description: String(data.description || ""),
          checkNumber: data.checkNumber ? String(data.checkNumber) : undefined,
          memo: data.memo ? String(data.memo) : undefined,
          sourceType: data.sourceType ? String(data.sourceType) : undefined,
          sourceId: data.sourceId ? String(data.sourceId) : undefined,
          invoiceNumbers: data.invoiceNumbers
            ? String(data.invoiceNumbers)
            : undefined,
        },
      });

      const items = await tx.checkRunItem.findMany({
        where: { checkRunId, tenantId, deletedAt: null },
      });
      const totalAmount = sumMoney(
        items.map((it) => it.amount),
        2,
      ).toNumber(2);

      const updated = await tx.checkRun.updateMany({
        where: { id: checkRunId, tenantId, status: "draft", deletedAt: null },
        data: { totalItems: items.length, totalAmount },
      });

      if (updated.count === 0) {
        throw new Error("CHECK_RUN_NOT_DRAFT");
      }

      return { data: newItem };
    });
  } catch (error) {
    if (error instanceof Error && error.message === "CHECK_RUN_NOT_DRAFT") {
      return {
        error: "INVALID_STATE" as const,
        message: "Only draft check runs can be modified.",
      };
    }
    throw error;
  }
};

export const approveCheckRun = async (
  id: string,
  tenantId: string,
  userId: string,
  approverRole?: string,
) => {
  const result = await runInTransaction(async (tx) => {
    if (typeof tx.$queryRaw === "function") {
      await tx.$queryRaw`
        SELECT id FROM "check_runs"
        WHERE id = ${id} AND "tenantId" = ${tenantId} AND "deletedAt" IS NULL
        FOR UPDATE
      `;
    }

    const run = await tx.checkRun.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!run) {
      return { error: "NOT_FOUND" as const };
    }

    if (run.status !== "draft" && run.status !== "review") {
      return { error: "INVALID_STATE" as const };
    }

    const sodCheck = await checkSegregationOfDuties(tx, {
      tenantId,
      domain: "payouts",
      creatorId: run.createdBy,
      approverId: userId,
      amount: run.totalAmount,
      entityLabel: "check run",
    });

    if (!sodCheck.allowed) {
      return {
        error: "SOD_VIOLATION" as const,
        message: sodCheck.message,
      };
    }

    const evaluatedAmount =
      toMoneyNumber(run.baseAmount, 2) > 0 ? run.baseAmount : run.totalAmount;
    const matrixResult = await evaluateOrAdvanceApprovalMatrix(
      tx as unknown as ApprovalMatrixDbClient,
      {
        tenantId,
        entityType: "CHECK_RUN",
        entityId: id,
        amount: evaluatedAmount,
        currency: run.currency,
        requestedBy: run.createdBy,
        approverId: userId,
        approverRole,
      },
    );

    if (matrixResult.status === "SOD_VIOLATION") {
      return {
        error: "SOD_VIOLATION" as const,
        message: matrixResult.message,
      };
    }
    if (matrixResult.status === "ROLE_REQUIRED") {
      return {
        error: "APPROVAL_ROLE_REQUIRED" as const,
        message: matrixResult.message,
      };
    }
    if (matrixResult.status === "PENDING_NEXT_STEP") {
      return {
        data: {
          ...run,
          approvalStatus: "PENDING_NEXT_STEP" as const,
          approvalRequest: matrixResult.approvalRequest,
        },
      };
    }

    const updated = await tx.checkRun.updateMany({
      where: {
        id,
        tenantId,
        status: { in: ["draft", "review"] },
        deletedAt: null,
      },
      data: {
        status: "approved",
        approvedBy: userId,
        approvedAt: new Date(),
      },
    });

    if (updated.count === 0) {
      return { error: "INVALID_STATE" as const };
    }

    const updatedRun = await tx.checkRun.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    return { data: updatedRun };
  });

  return result;
};

interface ClearanceQueueJob {
  tenantId: string;
  projectId: string;
  waiverId: string;
  type: "UNCONDITIONAL";
  amount: number;
}

interface ClearanceItem {
  id: string;
  tenantId: string;
  payeeType: string;
  payeeId: string;
  amount: import("@pillar/database").Prisma.Decimal | number;
  sourceType?: string | null;
  sourceId?: string | null;
}

/**
 * Shared clearance execution helper:
 * - Resolves sources (POs, Expenses, PayApps, RetainageReleases)
 * - Generates unconditional lien waivers for vendors and subcontractors
 * - Bulk-records DEBIT entries to the financial ledger
 * - Returns background jobs to enqueue post-commit
 */
async function executeItemsClearance(
  tx: import("@pillar/database").Prisma.TransactionClient,
  tenantId: string,
  items: ClearanceItem[],
): Promise<{ jobs: ClearanceQueueJob[] }> {
  const jobs: ClearanceQueueJob[] = [];
  if (items.length === 0) return { jobs };

  // 1. Group all source IDs by sourceType to eliminate N+1 queries
  const poIds = new Set<string>();
  const expenseIds = new Set<string>();
  const payAppIds = new Set<string>();
  const retainageReleaseIds = new Set<string>();

  for (const item of items) {
    if (!item.sourceId) continue;
    if (item.sourceType === "purchase_order") poIds.add(item.sourceId);
    else if (item.sourceType === "expense") expenseIds.add(item.sourceId);
    else if (item.sourceType === "payment_application")
      payAppIds.add(item.sourceId);
    else if (item.sourceType === "retainage_release")
      retainageReleaseIds.add(item.sourceId);
  }

  // 2. Fetch all sources in parallel batches (including source currency)
  const [pos, expenses, payApps, retainageReleases] = await Promise.all([
    poIds.size > 0
      ? tx.purchaseOrder.findMany({
          where: {
            id: { in: Array.from(poIds) },
            tenantId,
            deletedAt: null,
          },
          select: { id: true, projectId: true, vendorId: true, currency: true },
        })
      : [],
    expenseIds.size > 0
      ? tx.expense.findMany({
          where: {
            id: { in: Array.from(expenseIds) },
            tenantId,
            deletedAt: null,
          },
          select: { id: true, projectId: true, currency: true },
        })
      : [],
    payAppIds.size > 0
      ? tx.paymentApplication.findMany({
          where: {
            id: { in: Array.from(payAppIds) },
            tenantId,
            deletedAt: null,
          },
          select: {
            id: true,
            projectId: true,
            subcontractorId: true,
            project: { select: { currency: true } },
          },
        })
      : [],
    retainageReleaseIds.size > 0
      ? tx.retainageRelease.findMany({
          where: {
            id: { in: Array.from(retainageReleaseIds) },
            deletedAt: null,
            retainageRecord: { tenantId, deletedAt: null },
          },
          select: {
            id: true,
            retainageRecord: {
              select: {
                projectId: true,
                subcontractorId: true,
                project: { select: { currency: true } },
              },
            },
          },
        })
      : [],
  ]);

  // 3. Build fast O(1) in-memory resolution lookup maps
  const poMap = new Map(
    pos.map((p) => [
      p.id,
      {
        projectId: p.projectId,
        vendorId: p.vendorId,
        currency:
          (p as { currency?: string | null }).currency?.trim().toUpperCase() ||
          undefined,
      },
    ]),
  );
  const expenseMap = new Map(
    expenses.map((e) => [
      e.id,
      {
        projectId: e.projectId,
        vendorId: null,
        currency:
          (e as { currency?: string | null }).currency?.trim().toUpperCase() ||
          undefined,
      },
    ]),
  );
  const payAppMap = new Map(
    payApps.map((pa) => [
      pa.id,
      {
        projectId: pa.projectId,
        vendorId: pa.subcontractorId,
        currency:
          (pa as { project?: { currency?: string | null } }).project?.currency
            ?.trim()
            .toUpperCase() || undefined,
      },
    ]),
  );
  const retainageMap = new Map(
    retainageReleases.map((rr) => [
      rr.id,
      {
        projectId: rr.retainageRecord.projectId,
        vendorId: rr.retainageRecord.subcontractorId,
        currency:
          (
            rr.retainageRecord as { project?: { currency?: string | null } }
          ).project?.currency
            ?.trim()
            .toUpperCase() || undefined,
      },
    ]),
  );

  // 4. Resolve items in-memory and prepare batch operations
  const ledgerEntries: Array<{
    tenantId: string;
    projectId: string;
    amount: import("@pillar/database").Prisma.Decimal | number;
    currency?: string;
    entryType: "DEBIT";
    sourceCategory:
      | "EXPENSE"
      | "PAYMENT_APPLICATION"
      | "PURCHASE_ORDER"
      | "CHECK_RUN"
      | "CHANGE_ORDER"
      | "RETAINAGE";
    sourceId: string;
    description: string;
  }> = [];

  for (const item of items) {
    let projectId: string | null = null;
    let vendorId: string | null = null;
    let sourceCurrency: string | undefined;

    if (item.sourceType === "purchase_order" && item.sourceId) {
      const resolved = poMap.get(item.sourceId);
      if (resolved) {
        projectId = resolved.projectId;
        vendorId = resolved.vendorId;
        sourceCurrency = resolved.currency;
      }
    } else if (item.sourceType === "expense" && item.sourceId) {
      const resolved = expenseMap.get(item.sourceId);
      if (resolved) {
        projectId = resolved.projectId;
        sourceCurrency = resolved.currency;
      }
    } else if (item.sourceType === "payment_application" && item.sourceId) {
      const resolved = payAppMap.get(item.sourceId);
      if (resolved) {
        projectId = resolved.projectId;
        vendorId = resolved.vendorId;
        sourceCurrency = resolved.currency;
      }
    } else if (item.sourceType === "retainage_release" && item.sourceId) {
      const resolved = retainageMap.get(item.sourceId);
      if (resolved) {
        projectId = resolved.projectId;
        vendorId = resolved.vendorId;
        sourceCurrency = resolved.currency;
      }
    }

    if (
      projectId &&
      (item.payeeType === "vendor" || item.payeeType === "subcontractor")
    ) {
      const finalVendorId = vendorId || item.payeeId;

      const waiver = await tx.lienWaiver.create({
        data: {
          tenantId,
          projectId,
          vendorId: finalVendorId,
          type: "UNCONDITIONAL",
          amount: item.amount,
          status: "DRAFT",
        },
      });

      jobs.push({
        tenantId,
        projectId,
        waiverId: waiver.id,
        type: "UNCONDITIONAL",
        amount: MoneyDecimal.from(item.amount).toNumber(2),
      });
    }

    if (projectId) {
      let sourceCategory:
        | "EXPENSE"
        | "PAYMENT_APPLICATION"
        | "PURCHASE_ORDER"
        | "CHECK_RUN"
        | "CHANGE_ORDER"
        | "RETAINAGE" = "CHECK_RUN";
      if (item.sourceType === "expense") sourceCategory = "EXPENSE";
      else if (item.sourceType === "payment_application")
        sourceCategory = "PAYMENT_APPLICATION";
      else if (item.sourceType === "purchase_order")
        sourceCategory = "PURCHASE_ORDER";
      else if (item.sourceType === "retainage_release")
        sourceCategory = "RETAINAGE";

      ledgerEntries.push({
        tenantId,
        projectId,
        amount: item.amount,
        ...(sourceCurrency ? { currency: sourceCurrency } : {}),
        entryType: "DEBIT",
        sourceCategory,
        sourceId: item.sourceId || item.id,
        description: `Payment cleared for ${item.sourceType || "item"} via Check Run`,
      });
    }
  }

  // 5. Bulk insert ledger records
  if (ledgerEntries.length > 0) {
    await ledgerService.recordEntries(ledgerEntries, tx);
  }

  return { jobs };
}

export const processCheckRun = async (id: string, tenantId: string) => {
  // Track BullMQ jobs to enqueue after the transaction commits successfully
  const jobsToEnqueue: ClearanceQueueJob[] = [];

  const result = await runInTransaction(async (tx) => {
    const run = await tx.checkRun.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!run) {
      return { error: "NOT_FOUND" as const };
    }

    if (run.status !== "approved") {
      return { error: "INVALID_STATE" as const };
    }

    const periodCheck = await checkOpenAccountingPeriod(
      tx as unknown as PeriodCheckDbClient,
      {
        tenantId,
        postingDate: run.runDate,
      },
    );
    if (!periodCheck.open) {
      return {
        error: "CLOSED_PERIOD" as const,
        message: periodCheck.message,
      };
    }

    const isCheck = run.paymentMethod === "check";
    const nextStatus = isCheck ? "processing" : "completed";

    await tx.checkRun.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: {
        status: nextStatus,
        processedAt: new Date(),
        ...(isCheck ? {} : { completedAt: new Date() }),
      },
    });

    const items = await tx.checkRunItem.findMany({
      where: { checkRunId: id, tenantId, deletedAt: null },
    });

    await tx.checkRunItem.updateMany({
      where: { checkRunId: id, tenantId, deletedAt: null },
      data: {
        status: isCheck ? "printed" : "cleared",
      },
    });

    // If electronic payment (ACH/Wire), immediately clear items, debit ledger, and issue waivers
    if (!isCheck && items.length > 0) {
      const { jobs } = await executeItemsClearance(tx, tenantId, items);
      jobsToEnqueue.push(...jobs);
    }

    const updatedRun = await tx.checkRun.findFirst({
      where: { id, tenantId, deletedAt: null },
    });

    return { data: updatedRun };
  });

  // Safe Post-Commit Queue Dispatch
  if ("data" in result && jobsToEnqueue.length > 0) {
    await Promise.all(
      jobsToEnqueue.map((job) => reportsQueue.add("generate-lien-waiver", job)),
    );
  }

  return result;
};

/**
 * Clears an individual check run item (e.g., printed physical check has cleared the bank account).
 * Debits the financial ledger and issues unconditional lien waiver.
 */
export const clearCheckRunItem = async (
  checkRunId: string,
  itemId: string,
  tenantId: string,
) => {
  const checkRun = await prisma.checkRun.findFirst({
    where: { id: checkRunId, tenantId, deletedAt: null },
  });
  if (!checkRun) {
    return { error: "NOT_FOUND" as const };
  }

  const item = await prisma.checkRunItem.findFirst({
    where: { id: itemId, checkRunId, tenantId, deletedAt: null },
  });
  if (!item) {
    return { error: "ITEM_NOT_FOUND" as const };
  }

  if (item.status === "cleared") {
    return {
      error: "ALREADY_CLEARED" as const,
      message: "Check item is already cleared.",
    };
  }

  const periodCheck = await checkOpenAccountingPeriod(
    prisma as unknown as PeriodCheckDbClient,
    {
      tenantId,
      postingDate: checkRun.runDate,
    },
  );
  if (!periodCheck.open) {
    return {
      error: "CLOSED_PERIOD" as const,
      message: periodCheck.message,
    };
  }

  const jobsToEnqueue: ClearanceQueueJob[] = [];

  const result = await runInTransaction(async (tx) => {
    await tx.checkRunItem.updateMany({
      where: { id: itemId, checkRunId, tenantId, deletedAt: null },
      data: {
        status: "cleared",
        clearedAt: new Date(),
      },
    });

    const clearedItem = await tx.checkRunItem.findFirst({
      where: { id: itemId, checkRunId, tenantId, deletedAt: null },
    });

    if (clearedItem) {
      const { jobs } = await executeItemsClearance(tx, tenantId, [clearedItem]);
      jobsToEnqueue.push(...jobs);
    }

    // If all items are now cleared, mark the check run as completed
    const remainingUncleared = await tx.checkRunItem.count({
      where: {
        checkRunId,
        tenantId,
        deletedAt: null,
        status: { not: "cleared" },
      },
    });

    if (remainingUncleared === 0) {
      await tx.checkRun.updateMany({
        where: { id: checkRunId, tenantId, deletedAt: null },
        data: {
          status: "completed",
          completedAt: new Date(),
        },
      });
    }

    return { data: clearedItem };
  });

  if ("data" in result && jobsToEnqueue.length > 0) {
    await Promise.all(
      jobsToEnqueue.map((job) => reportsQueue.add("generate-lien-waiver", job)),
    );
  }

  return result;
};

/**
 * Clears all pending/printed check run items in bulk.
 * Debits the financial ledger and issues unconditional lien waivers for all cleared items.
 */
export const clearAllCheckRunItems = async (
  checkRunId: string,
  tenantId: string,
) => {
  const checkRun = await prisma.checkRun.findFirst({
    where: { id: checkRunId, tenantId, deletedAt: null },
  });
  if (!checkRun) {
    return { error: "NOT_FOUND" as const };
  }

  const periodCheck = await checkOpenAccountingPeriod(
    prisma as unknown as PeriodCheckDbClient,
    {
      tenantId,
      postingDate: checkRun.runDate,
    },
  );
  if (!periodCheck.open) {
    return {
      error: "CLOSED_PERIOD" as const,
      message: periodCheck.message,
    };
  }

  const jobsToEnqueue: ClearanceQueueJob[] = [];

  const result = await runInTransaction(async (tx) => {
    const itemsToClear = await tx.checkRunItem.findMany({
      where: {
        checkRunId,
        tenantId,
        deletedAt: null,
        status: { not: "cleared" },
      },
    });

    if (itemsToClear.length === 0) {
      const current = await tx.checkRun.findFirst({
        where: { id: checkRunId, tenantId, deletedAt: null },
        include: { items: { where: { deletedAt: null } } },
      });
      return { data: current };
    }

    await tx.checkRunItem.updateMany({
      where: {
        checkRunId,
        tenantId,
        deletedAt: null,
        status: { not: "cleared" },
      },
      data: {
        status: "cleared",
        clearedAt: new Date(),
      },
    });

    const { jobs } = await executeItemsClearance(tx, tenantId, itemsToClear);
    jobsToEnqueue.push(...jobs);

    await tx.checkRun.updateMany({
      where: { id: checkRunId, tenantId, deletedAt: null },
      data: {
        status: "completed",
        completedAt: new Date(),
      },
    });

    const updated = await tx.checkRun.findFirst({
      where: { id: checkRunId, tenantId, deletedAt: null },
      include: {
        items: { where: { deletedAt: null } },
      },
    });

    return { data: updated };
  });

  if ("data" in result && jobsToEnqueue.length > 0) {
    await Promise.all(
      jobsToEnqueue.map((job) => reportsQueue.add("generate-lien-waiver", job)),
    );
  }

  return result;
};

export const deleteCheckRunItem = async (
  id: string,
  itemId: string,
  tenantId: string,
) => {
  try {
    return await runInTransaction(async (tx) => {
      if (typeof tx.$queryRaw === "function") {
        await tx.$queryRaw`
          SELECT id FROM "check_runs"
          WHERE id = ${id} AND "tenantId" = ${tenantId} AND "deletedAt" IS NULL
          FOR UPDATE
        `;
      }

      const run = await tx.checkRun.findFirst({
        where: { id, tenantId, deletedAt: null },
      });
      if (!run) {
        return { error: "NOT_FOUND" as const };
      }

      if (run.status !== "draft") {
        return {
          error: "INVALID_STATE" as const,
          message: `Cannot remove items from a check run in '${run.status}' status. Only draft check runs can be modified.`,
        };
      }

      const existingItem = await tx.checkRunItem.findFirst({
        where: { id: itemId, checkRunId: id, tenantId, deletedAt: null },
      });
      if (!existingItem) {
        return { error: "NOT_FOUND" as const };
      }

      await tx.checkRunItem.updateMany({
        where: { id: itemId, tenantId, deletedAt: null },
        data: { deletedAt: new Date() },
      });

      const items = await tx.checkRunItem.findMany({
        where: { checkRunId: id, tenantId, deletedAt: null },
      });
      const totalAmount = sumMoney(
        items.map((item) => item.amount),
        2,
      ).toNumber(2);

      const updated = await tx.checkRun.updateMany({
        where: { id, tenantId, status: "draft", deletedAt: null },
        data: { totalItems: items.length, totalAmount },
      });

      if (updated.count === 0) {
        throw new Error("CHECK_RUN_NOT_DRAFT");
      }

      return { data: true };
    });
  } catch (error) {
    if (error instanceof Error && error.message === "CHECK_RUN_NOT_DRAFT") {
      return {
        error: "INVALID_STATE" as const,
        message: "Only draft check runs can be modified.",
      };
    }
    throw error;
  }
};

export const getPendingPayables = async (
  tenantId: string,
  accessScope?: ProjectAccessScope,
) => {
  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );

  const pendingPerDiem = await prisma.perDiemRecord.findMany({
    where: {
      tenantId,
      status: "approved",
      checkRunItemId: null,
      deletedAt: null,
      ...(allowedProjectIds !== undefined && {
        projectId: { in: allowedProjectIds },
      }),
    },
    include: {
      project: true,
    },
  });

  const pendingPayables = pendingPerDiem.map((pd) => ({
    sourceType: "per_diem",
    sourceId: pd.id,
    payeeType: "worker",
    payeeId: pd.workerId,
    payeeName: "Worker " + pd.workerId.slice(0, 8),
    amount: toMoneyNumber(pd.totalAmount, 2),
    description: `Per Diem: ${pd.startDate.toISOString().split("T")[0]} to ${
      pd.endDate.toISOString().split("T")[0]
    }`,
    dueDate: pd.createdAt,
  }));

  const pendingRetainage = await prisma.retainageRelease.findMany({
    where: {
      status: "approved",
      deletedAt: null,
      retainageRecord: {
        tenantId,
        deletedAt: null,
        ...(allowedProjectIds !== undefined && {
          projectId: { in: allowedProjectIds },
        }),
      },
    },
    include: { retainageRecord: true },
  });

  const retainagePayables = pendingRetainage.map((rr) => ({
    sourceType: "retainage_release",
    sourceId: rr.id,
    payeeType: "subcontractor",
    payeeId: rr.retainageRecord.subcontractorId || "unknown",
    payeeName:
      "Subcontractor " +
      (rr.retainageRecord.subcontractorId || "unknown").slice(0, 8),
    amount: toMoneyNumber(rr.releaseAmount, 2),
    description: `Retainage Release for Project ${rr.retainageRecord.projectId.slice(
      0,
      8,
    )}`,
    dueDate: rr.createdAt,
  }));

  return { data: [...pendingPayables, ...retainagePayables] };
};
