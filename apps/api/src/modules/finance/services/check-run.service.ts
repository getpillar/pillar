import { prisma } from "@pillar/database";
import { generateSequence } from "../../../common/utils/sequence.util.js";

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

  const year = new Date().getFullYear();
  const runNumber = await generateSequence(
    prisma,
    tenantId,
    `CHECK_RUN_${year}`,
    `CR-${year}`,
    3,
  );

  const run = await prisma.checkRun.create({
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

  return { data: run };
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

  const item = await prisma.$transaction(async (tx) => {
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
  const run = await prisma.checkRun.findUnique({ where: { id, tenantId } });
  if (!run) {
    return { error: "NOT_FOUND" };
  }

  const updatedRun = await prisma.checkRun.update({
    where: { id, tenantId },
    data: {
      status: "approved",
      approvedBy: userId,
      approvedAt: new Date(),
    },
  });

  return { data: updatedRun };
};

export const processCheckRun = async (id: string, tenantId: string) => {
  const run = await prisma.checkRun.findUnique({ where: { id, tenantId } });
  if (!run) {
    return { error: "NOT_FOUND" };
  }

  const result = await prisma.$transaction(async (tx) => {
    const updatedRun = await tx.checkRun.update({
      where: { id, tenantId },
      data: {
        status: "processing",
        processedAt: new Date(),
      },
    });

    await tx.checkRunItem.updateMany({
      where: { checkRunId: id },
      data: {
        status: updatedRun.paymentMethod === "check" ? "printed" : "cleared",
      },
    });

    return updatedRun;
  });

  return { data: result };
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

  await prisma.$transaction(async (tx) => {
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
