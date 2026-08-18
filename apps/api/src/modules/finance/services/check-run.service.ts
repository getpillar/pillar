import { runInTransaction, prisma } from "@pillar/database";
import { generateSequence } from "@/common/utils/sequence.util.js";
import { reportsQueue } from "@/common/queues.js";
import { ledgerService } from "@/modules/finance/services/ledger.service.js";

export const getCheckRuns = async (tenantId: string) => {
  const runs = await prisma.checkRun.findMany({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { items: true } },
    },
    take: 50,
  });

  return { data: runs };
};

export const getCheckRunById = async (id: string, tenantId: string) => {
  const run = await prisma.checkRun.findUnique({
    where: { id, tenantId },
    include: { items: { where: { deletedAt: null } } },
  });

  if (!run) {
    return { error: "NOT_FOUND" };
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

      return tx.checkRun.create({
        data: {
          tenantId,
          runNumber,
          title: params.title,
          runDate: new Date(params.runDate),
          paymentMethod: params.paymentMethod,
          bankAccount: params.bankAccount,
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
  const run = await prisma.checkRun.findUnique({
    where: { id: checkRunId, tenantId },
  });
  if (!run) {
    return { error: "NOT_FOUND" };
  }

  const item = await runInTransaction(async (tx) => {
    const newItem = await tx.checkRunItem.create({
      data: {
        checkRunId: checkRunId,
        tenantId: tenantId,
        payeeType: String(data.payeeType),
        payeeId: String(data.payeeId),
        payeeName: String(data.payeeName),
        amount: Number(data.amount),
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

    const items = await tx.checkRunItem.findMany({ where: { checkRunId } });
    const totalAmount = items.reduce(
      (sum, item) => sum + Number(item.amount),
      0,
    );

    await tx.checkRun.update({
      where: { id: checkRunId },
      data: { totalItems: items.length, totalAmount },
    });

    return newItem;
  });

  return { data: item };
};

export const approveCheckRun = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const result = await runInTransaction(async (tx) => {
    const run = await tx.checkRun.findFirst({ where: { id, tenantId } });
    if (!run) {
      return { error: "NOT_FOUND" };
    }

    if (run.status !== "draft" && run.status !== "review") {
      return { error: "INVALID_STATE" };
    }

    const updatedRun = await tx.checkRun.update({
      where: { id },
      data: {
        status: "approved",
        approvedBy: userId,
        approvedAt: new Date(),
      },
    });

    return { data: updatedRun };
  });

  return result;
};

export const processCheckRun = async (id: string, tenantId: string) => {
  const result = await runInTransaction(async (tx) => {
    const run = await tx.checkRun.findFirst({ where: { id, tenantId } });
    if (!run) {
      return { error: "NOT_FOUND" };
    }

    if (run.status !== "approved") {
      return { error: "INVALID_STATE" };
    }

    const updatedRun = await tx.checkRun.update({
      where: { id },
      data: {
        status: "processing",
        processedAt: new Date(),
      },
    });

    const items = await tx.checkRunItem.findMany({ where: { checkRunId: id } });

    await tx.checkRunItem.updateMany({
      where: { checkRunId: id },
      data: {
        status: updatedRun.paymentMethod === "check" ? "printed" : "cleared",
      },
    });

    if (updatedRun.paymentMethod !== "check") {
      for (const item of items) {
        let projectId: string | null = null;
        let vendorId: string | null = null;

        if (item.sourceType === "purchase_order" && item.sourceId) {
          const po = await tx.purchaseOrder.findUnique({
            where: { id: item.sourceId },
          });
          if (po) {
            projectId = po.projectId;
            vendorId = po.vendorId;
          }
        } else if (item.sourceType === "expense" && item.sourceId) {
          const expense = await tx.expense.findUnique({
            where: { id: item.sourceId },
          });
          if (expense) {
            projectId = expense.projectId;
            // Expense does not have vendorId
          }
        } else if (item.sourceType === "payment_application" && item.sourceId) {
          const payApp = await tx.paymentApplication.findUnique({
            where: { id: item.sourceId },
          });
          if (payApp) {
            projectId = payApp.projectId;
            vendorId = payApp.subcontractorId;
          }
        } else if (item.sourceType === "retainage_release" && item.sourceId) {
          const release = await tx.retainageRelease.findUnique({
            where: { id: item.sourceId },
            include: { retainageRecord: true },
          });
          if (release) {
            projectId = release.retainageRecord.projectId;
            vendorId = release.retainageRecord.subcontractorId;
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

          await reportsQueue.add("generate-lien-waiver", {
            tenantId,
            projectId,
            waiverId: waiver.id,
            type: "UNCONDITIONAL",
            amount: Number(item.amount),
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

          await ledgerService.recordEntry(
            {
              tenantId,
              projectId,
              amount: item.amount,
              currency: "USD",
              entryType: "DEBIT",
              sourceCategory,
              sourceId: item.sourceId || item.id,
              description: `Payment cleared for ${item.sourceType} via Check Run`,
            },
            tx,
          );
        }
      }
    }

    return { data: updatedRun };
  });

  return result;
};

export const deleteCheckRunItem = async (
  id: string,
  itemId: string,
  tenantId: string,
) => {
  const run = await prisma.checkRun.findUnique({ where: { id, tenantId } });
  if (!run) {
    return { error: "NOT_FOUND" };
  }

  const existingItem = await prisma.checkRunItem.findUnique({
    where: { id: itemId, checkRunId: id },
  });
  if (!existingItem) {
    return { error: "NOT_FOUND" };
  }

  await runInTransaction(async (tx) => {
    await tx.checkRunItem.delete({ where: { id: itemId } });

    const items = await tx.checkRunItem.findMany({ where: { checkRunId: id } });
    const totalAmount = items.reduce(
      (sum, item) => sum + Number(item.amount),
      0,
    );

    await tx.checkRun.update({
      where: { id },
      data: { totalItems: items.length, totalAmount },
    });
  });

  return { data: true };
};

export const getPendingPayables = async (tenantId: string) => {
  const pendingPerDiem = await prisma.perDiemRecord.findMany({
    where: {
      tenantId,
      status: "approved",
      checkRunItemId: null,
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
    amount: Number(pd.totalAmount),
    description: `Per Diem: ${pd.startDate.toISOString().split("T")[0]} to ${
      pd.endDate.toISOString().split("T")[0]
    }`,
    dueDate: pd.createdAt,
  }));

  const pendingRetainage = await prisma.retainageRelease.findMany({
    where: {
      status: "approved",
      retainageRecord: { tenantId },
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
    amount: Number(rr.releaseAmount),
    description: `Retainage Release for Project ${rr.retainageRecord.projectId.slice(
      0,
      8,
    )}`,
    dueDate: rr.createdAt,
  }));

  return { data: [...pendingPayables, ...retainagePayables] };
};
