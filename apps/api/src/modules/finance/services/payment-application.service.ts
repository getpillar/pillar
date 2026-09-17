import { prisma, runInTransaction } from "@pillar/database";
import type {
  CreatePaymentApplication,
  PaymentApplicationStatus,
} from "@pillar/shared";
import { generateSequenceInt } from "@/common/utils/sequence.util.js";
import { ledgerService } from "@/modules/finance/services/ledger.service.js";
import { reportsQueue } from "@/common/queues.js";
import { validatePaymentApplicationTransition } from "@/modules/finance/domain/payment-application.rules.js";

function toNum(val: unknown): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === "number") return val;
  if (
    typeof val === "object" &&
    val !== null &&
    "toNumber" in val &&
    typeof (val as { toNumber: () => number }).toNumber === "function"
  ) {
    return (val as { toNumber: () => number }).toNumber();
  }
  return Number(val) || 0;
}

function formatPayAppResponse<T extends Record<string, unknown>>(app: T) {
  const lineItems = Array.isArray(app.lineItems)
    ? (app.lineItems as Record<string, unknown>[]).map((li) => ({
        ...li,
        scheduledValue: toNum(li.scheduledValue),
        workCompletedFromPrevious: toNum(li.workCompletedFromPrevious),
        workCompletedThisPeriod: toNum(li.workCompletedThisPeriod),
        materialsPresentlyStored: toNum(li.materialsPresentlyStored),
        totalCompletedAndStored: toNum(li.totalCompletedAndStored),
        percentageComplete: toNum(li.percentageComplete),
        balanceToFinish: toNum(li.balanceToFinish),
        retainage: toNum(li.retainage),
      }))
    : undefined;

  return {
    ...app,
    originalContractSum: toNum(app.originalContractSum),
    netChangeByChangeOrders: toNum(app.netChangeByChangeOrders),
    contractSumToDate: toNum(app.contractSumToDate),
    totalCompletedAndStored: toNum(app.totalCompletedAndStored),
    retainagePercentage: toNum(app.retainagePercentage),
    totalRetainage: toNum(app.totalRetainage),
    totalEarnedLessRetainage: toNum(app.totalEarnedLessRetainage),
    lessPreviousCertificates: toNum(app.lessPreviousCertificates),
    currentPaymentDue: toNum(app.currentPaymentDue),
    balanceToFinish: toNum(app.balanceToFinish),
    lineItems,
  };
}

export interface PaymentApplicationPaginationQuery {
  page?: number;
  limit?: number;
}

export const getPaymentApplications = async (
  projectId: string,
  tenantId: string,
  query: PaymentApplicationPaginationQuery = {},
) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const where = { tenantId, projectId, deletedAt: null };
  const [apps, total] = await Promise.all([
    prisma.paymentApplication.findMany({
      where,
      skip,
      take: limit,
      orderBy: { applicationNumber: "desc" },
      include: {
        lineItems: { where: { deletedAt: null } },
        subcontractor: true,
      },
    }),
    prisma.paymentApplication.count({ where }),
  ]);

  return {
    data: apps.map(formatPayAppResponse),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getPaymentApplicationById = async (
  id: string,
  tenantId: string,
) => {
  const payApp = await prisma.paymentApplication.findUnique({
    where: { id, tenantId },
    include: {
      lineItems: { where: { deletedAt: null } },
      project: true,
      subcontractor: true,
    },
  });

  if (!payApp || payApp.deletedAt) {
    return { error: "NOT_FOUND" };
  }

  return { data: formatPayAppResponse(payApp) };
};

export const createPaymentApplication = async (
  tenantId: string,
  data: CreatePaymentApplication,
) => {
  const project = await prisma.project.findUnique({
    where: { id: data.projectId, tenantId },
  });
  if (!project) {
    return { error: "NOT_FOUND" };
  }

  // Calculate G702 / G703 macro values
  const originalContractSum = data.lineItems.reduce(
    (acc, curr) => acc + curr.scheduledValue,
    0,
  );
  const netChangeByChangeOrders = 0;
  const contractSumToDate = originalContractSum + netChangeByChangeOrders;

  const totalCompletedAndStored = data.lineItems.reduce(
    (acc, curr) =>
      acc +
      curr.workCompletedFromPrevious +
      curr.workCompletedThisPeriod +
      curr.materialsPresentlyStored,
    0,
  );

  const retainagePercentage = data.retainagePercentage;
  const totalRetainage = totalCompletedAndStored * (retainagePercentage / 100);
  const totalEarnedLessRetainage = totalCompletedAndStored - totalRetainage;

  const payApp = await runInTransaction(async (tx) => {
    const scopeId = data.subcontractorId
      ? `${data.projectId}:${data.subcontractorId}`
      : data.projectId;

    const applicationNumber =
      data.applicationNumber && data.applicationNumber > 0
        ? data.applicationNumber
        : await generateSequenceInt(tx, scopeId, "PAYMENT_APP");

    // Previous certificate amounts
    const previousApps = await tx.paymentApplication.aggregate({
      where: {
        tenantId,
        projectId: data.projectId,
        subcontractorId: data.subcontractorId || null,
        applicationNumber: { lt: applicationNumber },
        deletedAt: null,
      },
      _sum: {
        currentPaymentDue: true,
      },
    });
    const lessPreviousCertificates = Number(
      previousApps._sum.currentPaymentDue || 0,
    );

    const currentPaymentDue =
      totalEarnedLessRetainage - lessPreviousCertificates;
    const balanceToFinish = contractSumToDate - totalEarnedLessRetainage;

    return tx.paymentApplication.create({
      data: {
        tenantId,
        projectId: data.projectId,
        subcontractorId: data.subcontractorId || null,
        applicationNumber,
        periodStart: new Date(data.periodStart),
        periodEnd: new Date(data.periodEnd),
        dateOfApplication: new Date(data.dateOfApplication),

        originalContractSum,
        netChangeByChangeOrders,
        contractSumToDate,
        totalCompletedAndStored,
        retainagePercentage,
        totalRetainage,
        totalEarnedLessRetainage,
        lessPreviousCertificates,
        currentPaymentDue,
        balanceToFinish,

        lineItems: {
          create: data.lineItems.map((item) => {
            const itemTotalCompleted =
              item.workCompletedFromPrevious +
              item.workCompletedThisPeriod +
              item.materialsPresentlyStored;
            const itemPercentageComplete =
              item.scheduledValue > 0
                ? (itemTotalCompleted / item.scheduledValue) * 100
                : 0;
            const itemBalanceToFinish =
              item.scheduledValue - itemTotalCompleted;
            const itemRetainage =
              itemTotalCompleted * (retainagePercentage / 100);

            return {
              tenantId,
              budgetItemId: item.budgetItemId || null,
              description: item.description,
              scheduledValue: item.scheduledValue,
              workCompletedFromPrevious: item.workCompletedFromPrevious,
              workCompletedThisPeriod: item.workCompletedThisPeriod,
              materialsPresentlyStored: item.materialsPresentlyStored,
              totalCompletedAndStored: itemTotalCompleted,
              percentageComplete: itemPercentageComplete,
              balanceToFinish: itemBalanceToFinish,
              retainage: itemRetainage,
            };
          }),
        },
      },
      include: { lineItems: true, subcontractor: true },
    });
  });

  return { data: formatPayAppResponse(payApp) };
};

export const updatePaymentApplicationStatus = async (
  id: string,
  tenantId: string,
  status: PaymentApplicationStatus,
  userId?: string,
) => {
  const existing = await prisma.paymentApplication.findUnique({
    where: { id, tenantId },
    include: { lineItems: true },
  });

  if (!existing || existing.deletedAt) {
    return { error: "NOT_FOUND" };
  }

  const transitionCheck = validatePaymentApplicationTransition(
    existing.status,
    status,
  );
  if (!transitionCheck.valid) {
    return {
      error: "INVALID_STATUS_TRANSITION",
      message: transitionCheck.error,
    };
  }

  if (status === "approved" && existing.subcontractorId) {
    const sub = await prisma.subcontractor.findFirst({
      where: { id: existing.subcontractorId, tenantId },
    });

    if (sub && sub.insuranceExpiry && sub.insuranceExpiry < new Date()) {
      return {
        error: "INSURANCE_EXPIRED",
        message:
          "Cannot approve payment application: Subcontractor insurance certificate has expired.",
      };
    }
  }

  const jobsToEnqueue: Array<{
    tenantId: string;
    projectId: string;
    waiverId: string;
    type: "CONDITIONAL";
    amount: number;
  }> = [];

  const result = await runInTransaction(async (tx) => {
    await tx.paymentApplication.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: { status },
    });

    const updated = await tx.paymentApplication.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { lineItems: true, subcontractor: true },
    });

    if (!updated) {
      throw new Error("NOT_FOUND");
    }

    if (status === "approved" && existing.status !== "approved") {
      // 1. Auto-create RetainageRecord if retainage amount > 0
      if (toNum(updated.totalRetainage) > 0) {
        await tx.retainageRecord.create({
          data: {
            tenantId,
            projectId: updated.projectId,
            subcontractorId: updated.subcontractorId,
            paymentApplicationId: updated.id,
            retainagePercent: updated.retainagePercentage,
            grossAmount: updated.totalCompletedAndStored,
            retainedAmount: updated.totalRetainage,
            balanceHeld: updated.totalRetainage,
            releasedAmount: 0,
            periodFrom: updated.periodStart,
            periodTo: updated.periodEnd,
            status: "held",
            createdBy: userId,
          },
        });
      }

      // 2. Auto-create LienWaiver (CONDITIONAL) for payment amount
      if (toNum(updated.currentPaymentDue) > 0) {
        const waiver = await tx.lienWaiver.create({
          data: {
            tenantId,
            projectId: updated.projectId,
            type: "CONDITIONAL",
            status: "PENDING_SIGNATURE",
            amount: updated.currentPaymentDue,
          },
        });

        jobsToEnqueue.push({
          tenantId,
          projectId: updated.projectId,
          waiverId: waiver.id,
          type: "CONDITIONAL",
          amount: toNum(updated.currentPaymentDue),
        });
      }

      // 3. Record Financial Ledger DEBIT
      await ledgerService.recordEntry(
        {
          tenantId,
          projectId: updated.projectId,
          amount: updated.currentPaymentDue,
          entryType: "DEBIT",
          sourceCategory: "PAYMENT_APPLICATION",
          sourceId: updated.id,
          description: `Payment Application #${updated.applicationNumber} approved`,
          recordedBy: userId,
        },
        tx,
      );
    }

    return updated;
  });

  if (jobsToEnqueue.length > 0) {
    await Promise.all(
      jobsToEnqueue.map((job) => reportsQueue.add("generate-lien-waiver", job)),
    );
  }

  return { data: formatPayAppResponse(result) };
};

export const seedNextPaymentApplication = async (
  projectId: string,
  tenantId: string,
  subcontractorId?: string,
) => {
  const latestApp = await prisma.paymentApplication.findFirst({
    where: {
      projectId,
      tenantId,
      subcontractorId: subcontractorId || null,
      deletedAt: null,
    },
    orderBy: { applicationNumber: "desc" },
    include: { lineItems: true },
  });

  if (!latestApp) {
    // If no existing app, seed line items from project budget items (Schedule of Values)
    const budgetItems = await prisma.budgetItem.findMany({
      where: { projectId, tenantId, deletedAt: null },
      orderBy: { createdAt: "asc" },
    });

    const now = new Date();
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);

    return {
      data: {
        projectId,
        subcontractorId,
        applicationNumber: 1,
        periodStart: firstDay.toISOString(),
        periodEnd: lastDay.toISOString(),
        dateOfApplication: now.toISOString(),
        retainagePercentage: 10,
        lineItems: budgetItems.map((item) => ({
          budgetItemId: item.id,
          description: item.description,
          scheduledValue: toNum(item.estimatedCost),
          workCompletedFromPrevious: 0,
          workCompletedThisPeriod: 0,
          materialsPresentlyStored: 0,
        })),
      },
    };
  }

  // Seed Application #N+1 from Application #N
  const now = new Date();
  const nextAppNum = latestApp.applicationNumber + 1;
  const nextPeriodStart = new Date(latestApp.periodEnd);
  nextPeriodStart.setDate(nextPeriodStart.getDate() + 1);
  const nextPeriodEnd = new Date(
    nextPeriodStart.getFullYear(),
    nextPeriodStart.getMonth() + 1,
    0,
  );

  return {
    data: {
      projectId,
      subcontractorId: latestApp.subcontractorId,
      applicationNumber: nextAppNum,
      periodStart: nextPeriodStart.toISOString(),
      periodEnd: nextPeriodEnd.toISOString(),
      dateOfApplication: now.toISOString(),
      retainagePercentage: toNum(latestApp.retainagePercentage),
      lineItems: latestApp.lineItems.map((li) => ({
        budgetItemId: li.budgetItemId,
        description: li.description,
        scheduledValue: toNum(li.scheduledValue),
        workCompletedFromPrevious: toNum(li.totalCompletedAndStored),
        workCompletedThisPeriod: 0,
        materialsPresentlyStored: 0,
      })),
    },
  };
};
