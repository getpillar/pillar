import { prisma, runInTransaction } from "@pillar/database";
import {
  MoneyDecimal,
  allocateMoneyProportional,
  formatMoneyFixed,
  percentOfMoney,
  sumMoney,
  toMoneyNumber,
  type CreatePaymentApplication,
  type PaymentApplicationStatus,
} from "@pillar/shared";
import PdfPrinter from "pdfmake";
import { generateSequenceInt } from "@/common/utils/sequence.util.js";
import { ledgerService } from "@/modules/finance/services/ledger.service.js";
import { reportsQueue } from "@/common/queues.js";
import { validatePaymentApplicationTransition } from "@/modules/finance/domain/payment-application.rules.js";
import {
  computeTaxSummary,
  replaceEntityTaxLines,
  resolveTenantTaxProfile,
  type TaxDbClient,
} from "@/modules/finance/domain/tax-engine.rules.js";
import {
  closePendingApprovalRequest,
  ensureApprovalRequest,
  evaluateOrAdvanceApprovalMatrix,
  type ApprovalMatrixDbClient,
} from "@/common/services/approval-matrix.service.js";

function toNum(val: unknown): number {
  if (val === null || val === undefined || val === "") return 0;
  return toMoneyNumber(val as Parameters<typeof toMoneyNumber>[0], 2);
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
    taxAmount: toNum(app.taxAmount),
    withholdingAmount: toNum(app.withholdingAmount),
    netPayable:
      app.netPayable !== undefined && app.netPayable !== null
        ? toNum(app.netPayable)
        : toNum(app.currentPaymentDue),
    balanceToFinish: toNum(app.balanceToFinish),
    paidAt: app.paidAt
      ? app.paidAt instanceof Date
        ? app.paidAt.toISOString()
        : (app.paidAt as string)
      : null,
    paymentMethod: (app.paymentMethod as string) || null,
    paymentReference: (app.paymentReference as string) || null,
    lineItems,
  };
}

export const calculateNetChangeOrders = async (
  db: {
    changeOrder?: {
      findMany?: (args: {
        where: Record<string, unknown>;
        select?: Record<string, unknown>;
      }) => Promise<
        Array<{
          approvedCost?: unknown;
          estimatedCost?: unknown;
          subcontractorId?: string | null;
        }>
      >;
      aggregate?: (args: {
        where: Record<string, unknown>;
        _sum?: Record<string, unknown>;
      }) => Promise<{ _sum?: { approvedCost?: unknown } } | null>;
    };
  },
  tenantId: string,
  projectId: string,
  subcontractorId?: string | null,
): Promise<number> => {
  if (!db?.changeOrder) {
    return 0;
  }

  const scopedSubcontractorId = subcontractorId || null;
  const whereClause: Record<string, unknown> = {
    tenantId,
    projectId,
    status: "approved",
    deletedAt: null,
    subcontractorId: scopedSubcontractorId,
  };

  if (typeof db.changeOrder.findMany === "function") {
    const changeOrders = await db.changeOrder.findMany({
      where: whereClause,
      select: {
        approvedCost: true,
        estimatedCost: true,
      },
    });

    if (Array.isArray(changeOrders)) {
      let total = MoneyDecimal.zero();
      for (const co of changeOrders) {
        if (
          "subcontractorId" in co &&
          co.subcontractorId !== undefined &&
          (co.subcontractorId ?? null) !== scopedSubcontractorId
        ) {
          continue;
        }
        const approved = MoneyDecimal.from(
          co.approvedCost as Parameters<typeof MoneyDecimal.from>[0],
        );
        const effective = !approved.isZero()
          ? approved
          : MoneyDecimal.from(
              co.estimatedCost as Parameters<typeof MoneyDecimal.from>[0],
            );
        total = total.plus(effective);
      }
      return total.toNumber(2);
    }
  }

  if (typeof db.changeOrder.aggregate === "function") {
    const agg = await db.changeOrder.aggregate({
      where: whereClause,
      _sum: {
        approvedCost: true,
      },
    });
    return toNum(agg?._sum?.approvedCost);
  }

  return 0;
};

export const resolveVendorForSubcontractor = async (
  db: {
    subcontractor?: {
      findFirst?: (args: { where: Record<string, unknown> }) => Promise<{
        id?: string;
        email?: string | null;
        companyName?: string | null;
      } | null>;
    };
    vendor?: {
      findFirst?: (args: {
        where: Record<string, unknown>;
        select?: Record<string, unknown>;
      }) => Promise<{ id?: string } | null>;
    };
  },
  tenantId: string,
  subcontractorId?: string | null,
): Promise<string | null> => {
  if (
    !subcontractorId ||
    !db?.subcontractor?.findFirst ||
    !db?.vendor?.findFirst
  ) {
    return null;
  }

  const sub = await db.subcontractor.findFirst({
    where: { id: subcontractorId, tenantId, deletedAt: null },
  });

  if (!sub) {
    return null;
  }

  const conditions: Array<{ email?: string; companyName?: string }> = [];
  if (sub.email) {
    conditions.push({ email: sub.email });
  }
  if (sub.companyName) {
    conditions.push({ companyName: sub.companyName });
  }

  if (conditions.length === 0) {
    return null;
  }

  const vendor = await db.vendor.findFirst({
    where: {
      tenantId,
      deletedAt: null,
      OR: conditions,
    },
    select: { id: true },
  });

  return vendor?.id ?? null;
};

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
  if (!project || project.deletedAt) {
    return { error: "NOT_FOUND" };
  }

  if (data.subcontractorId) {
    const sub = await prisma.subcontractor.findFirst({
      where: { id: data.subcontractorId, tenantId, deletedAt: null },
    });
    if (!sub) {
      return { error: "SUBCONTRACTOR_NOT_FOUND" };
    }
  }

  const taxProfileResult = await resolveTenantTaxProfile(
    prisma as unknown as TaxDbClient,
    tenantId,
    data.taxProfileId,
  );
  if (!taxProfileResult.found) {
    return { error: "BAD_REQUEST", message: taxProfileResult.message };
  }

  // Calculate G702 / G703 macro values with exact base-10 decimal arithmetic
  const originalContractSumDec = sumMoney(
    data.lineItems.map((curr) => curr.scheduledValue),
    2,
  );

  const lineItemCompletedDecs = data.lineItems.map((curr) =>
    MoneyDecimal.from(curr.workCompletedFromPrevious)
      .plus(curr.workCompletedThisPeriod)
      .plus(curr.materialsPresentlyStored)
      .round(2),
  );

  const thisPeriodProgressDec = sumMoney(
    data.lineItems.map((curr) =>
      MoneyDecimal.from(curr.workCompletedThisPeriod)
        .plus(curr.materialsPresentlyStored)
        .round(2),
    ),
    2,
  );

  const totalCompletedAndStoredDec = sumMoney(lineItemCompletedDecs, 2);

  const retainagePercentDec = MoneyDecimal.from(data.retainagePercentage).round(
    2,
  );
  const totalRetainageDec = percentOfMoney(
    totalCompletedAndStoredDec,
    retainagePercentDec,
    2,
  );
  const allocatedLineRetainages = allocateMoneyProportional(
    totalRetainageDec,
    lineItemCompletedDecs,
    2,
  );
  const totalEarnedLessRetainageDec = totalCompletedAndStoredDec
    .minus(totalRetainageDec)
    .round(2);

  const originalContractSum = originalContractSumDec.toNumber(2);
  const totalCompletedAndStored = totalCompletedAndStoredDec.toNumber(2);
  const retainagePercentage = retainagePercentDec.toNumber(2);
  const totalRetainage = totalRetainageDec.toNumber(2);
  const totalEarnedLessRetainage = totalEarnedLessRetainageDec.toNumber(2);

  const payApp = await runInTransaction(async (tx) => {
    const netChangeByChangeOrdersDec = MoneyDecimal.from(
      await calculateNetChangeOrders(
        tx,
        tenantId,
        data.projectId,
        data.subcontractorId,
      ),
    ).round(2);
    const contractSumToDateDec = originalContractSumDec
      .plus(netChangeByChangeOrdersDec)
      .round(2);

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
    const lessPreviousCertificatesDec = MoneyDecimal.from(
      previousApps._sum.currentPaymentDue,
    ).round(2);

    const currentPaymentDueDec = totalEarnedLessRetainageDec
      .minus(lessPreviousCertificatesDec)
      .round(2);
    const balanceToFinishDec = contractSumToDateDec
      .minus(totalEarnedLessRetainageDec)
      .round(2);

    const netChangeByChangeOrders = netChangeByChangeOrdersDec.toNumber(2);
    const contractSumToDate = contractSumToDateDec.toNumber(2);
    const lessPreviousCertificates = lessPreviousCertificatesDec.toNumber(2);
    const currentPaymentDue = currentPaymentDueDec.toNumber(2);
    const balanceToFinish = balanceToFinishDec.toNumber(2);
    const thisPeriodRetainageDec = percentOfMoney(
      thisPeriodProgressDec,
      retainagePercentDec,
      2,
    );
    const taxSummary = computeTaxSummary({
      entityType: "PAYMENT_APPLICATION",
      subtotal: currentPaymentDue,
      retainageAmount: thisPeriodRetainageDec.toNumber(2),
      profile: taxProfileResult.profile,
    });

    const createdPayApp = await tx.paymentApplication.create({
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
        taxProfileId: taxSummary.taxProfileId,
        taxAmount: taxSummary.taxAmount,
        withholdingAmount: taxSummary.withholdingAmount,
        netPayable: taxSummary.netPayable,
        balanceToFinish,

        lineItems: {
          create: data.lineItems.map((item, idx) => {
            const scheduledDec = MoneyDecimal.from(item.scheduledValue).round(
              2,
            );
            const itemTotalCompletedDec =
              // eslint-disable-next-line security/detect-object-injection
              lineItemCompletedDecs[idx] ?? MoneyDecimal.zero();
            const itemPercentageCompleteDec = scheduledDec.isPositive()
              ? itemTotalCompletedDec.div(scheduledDec, 8).times(100).round(2)
              : MoneyDecimal.zero();
            const itemBalanceToFinishDec = scheduledDec
              .minus(itemTotalCompletedDec)
              .round(2);
            const itemRetainageDec =
              // eslint-disable-next-line security/detect-object-injection
              allocatedLineRetainages[idx] ?? MoneyDecimal.zero();

            return {
              tenantId,
              budgetItemId: item.budgetItemId || null,
              description: item.description,
              scheduledValue: scheduledDec.toNumber(2),
              workCompletedFromPrevious: MoneyDecimal.from(
                item.workCompletedFromPrevious,
              ).toNumber(2),
              workCompletedThisPeriod: MoneyDecimal.from(
                item.workCompletedThisPeriod,
              ).toNumber(2),
              materialsPresentlyStored: MoneyDecimal.from(
                item.materialsPresentlyStored,
              ).toNumber(2),
              totalCompletedAndStored: itemTotalCompletedDec.toNumber(2),
              percentageComplete: itemPercentageCompleteDec.toNumber(2),
              balanceToFinish: itemBalanceToFinishDec.toNumber(2),
              retainage: itemRetainageDec.toNumber(2),
            };
          }),
        },
      },
      include: { lineItems: true, subcontractor: true },
    });

    if (taxSummary.lines.length > 0 && createdPayApp?.id) {
      await replaceEntityTaxLines(tx as unknown as TaxDbClient, {
        tenantId,
        entityType: "PAYMENT_APPLICATION",
        entityId: createdPayApp.id,
        lines: taxSummary.lines,
      });
    }

    return createdPayApp;
  });

  return { data: formatPayAppResponse(payApp) };
};

export interface PayPaymentApplicationInput {
  paymentMethod?: string;
  paymentReference?: string;
  checkNumber?: string;
  paymentDate?: string | Date;
  amount?: number;
  notes?: string;
}

export type PaymentApplicationOperationResult =
  | {
      data: ReturnType<typeof formatPayAppResponse>;
      error?: undefined;
      message?: undefined;
    }
  | { data?: undefined; error: string; message?: string };

export const updatePaymentApplicationStatus = async (
  id: string,
  tenantId: string,
  status: PaymentApplicationStatus,
  userId?: string,
  metadata?: Partial<PayPaymentApplicationInput>,
  approverRole?: string,
): Promise<PaymentApplicationOperationResult> => {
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

  if (status === "paid") {
    return payPaymentApplication(
      id,
      tenantId,
      {
        paymentMethod: metadata?.paymentMethod,
        paymentReference:
          metadata?.paymentReference || metadata?.checkNumber || "PAID-MANUAL",
        paymentDate: metadata?.paymentDate,
        amount: metadata?.amount,
        notes: metadata?.notes,
      },
      userId,
    );
  }

  if (status === "approved" && existing.subcontractorId) {
    const sub = await prisma.subcontractor.findFirst({
      where: { id: existing.subcontractorId, tenantId, deletedAt: null },
    });

    if (!sub) {
      return {
        error: "SUBCONTRACTOR_NOT_FOUND",
        message:
          "Cannot approve payment application: Subcontractor not found or deactivated.",
      };
    }

    if (sub.insuranceExpiry && sub.insuranceExpiry < new Date()) {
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
    let dynamicNetChange = toNum(existing.netChangeByChangeOrders);
    let contractSumToDate = toNum(existing.contractSumToDate);
    let balanceToFinish = toNum(existing.balanceToFinish);

    if (status === "approved" && userId) {
      const evaluatedAmount =
        toNum((existing as { netPayable?: unknown }).netPayable) > 0
          ? toNum((existing as { netPayable?: unknown }).netPayable)
          : toNum(existing.currentPaymentDue);
      const matrixResult = await evaluateOrAdvanceApprovalMatrix(
        tx as unknown as ApprovalMatrixDbClient,
        {
          tenantId,
          entityType: "PAYMENT_APPLICATION",
          entityId: id,
          projectId: existing.projectId,
          amount: evaluatedAmount,
          currency: existing.currency,
          approverId: userId,
          approverRole,
          comments: metadata?.notes,
        },
      );

      if (matrixResult.status === "SOD_VIOLATION") {
        return {
          __approvalError: "SOD_VIOLATION" as const,
          message: matrixResult.message,
        };
      }
      if (matrixResult.status === "ROLE_REQUIRED") {
        return {
          __approvalError: "APPROVAL_ROLE_REQUIRED" as const,
          message: matrixResult.message,
        };
      }
      if (matrixResult.status === "PENDING_NEXT_STEP") {
        return {
          __pendingApprovalRequest: matrixResult.approvalRequest,
        };
      }
    }

    if (status === "approved") {
      const dynamicNetChangeDec = MoneyDecimal.from(
        await calculateNetChangeOrders(
          tx,
          tenantId,
          existing.projectId,
          existing.subcontractorId,
        ),
      ).round(2);
      const originalContractSumDec = MoneyDecimal.from(
        existing.originalContractSum,
      );
      const contractSumToDateDec = originalContractSumDec
        .plus(dynamicNetChangeDec)
        .round(2);
      const totalEarnedLessRetainageDec = MoneyDecimal.from(
        existing.totalEarnedLessRetainage,
      );
      const balanceToFinishDec = contractSumToDateDec
        .minus(totalEarnedLessRetainageDec)
        .round(2);

      dynamicNetChange = dynamicNetChangeDec.toNumber(2);
      contractSumToDate = contractSumToDateDec.toNumber(2);
      balanceToFinish = balanceToFinishDec.toNumber(2);
    }

    await tx.paymentApplication.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: {
        status,
        ...(status === "approved" && {
          netChangeByChangeOrders: dynamicNetChange,
          contractSumToDate,
          balanceToFinish,
        }),
      },
    });

    const updated = await tx.paymentApplication.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { lineItems: true, subcontractor: true },
    });

    if (!updated) {
      throw new Error("NOT_FOUND");
    }

    if (status === "approved" && existing.status !== "approved") {
      const resolvedVendorId = await resolveVendorForSubcontractor(
        tx,
        tenantId,
        updated.subcontractorId,
      );

      // 1. Auto-create RetainageRecord if retainage amount > 0 and no record exists yet
      if (toNum(updated.totalRetainage) > 0) {
        const existingRetainage =
          typeof tx?.retainageRecord?.findFirst === "function"
            ? await tx.retainageRecord.findFirst({
                where: {
                  tenantId,
                  projectId: updated.projectId,
                  paymentApplicationId: updated.id,
                  deletedAt: null,
                },
              })
            : null;

        if (!existingRetainage) {
          await tx.retainageRecord.create({
            data: {
              tenantId,
              projectId: updated.projectId,
              subcontractorId: updated.subcontractorId,
              vendorId: resolvedVendorId,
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
      }

      // 2. Auto-create LienWaiver (CONDITIONAL) for payment amount if not already existing
      if (toNum(updated.currentPaymentDue) > 0) {
        const existingWaiver =
          typeof tx?.lienWaiver?.findFirst === "function"
            ? await tx.lienWaiver.findFirst({
                where: {
                  tenantId,
                  projectId: updated.projectId,
                  vendorId: resolvedVendorId,
                  type: "CONDITIONAL",
                  amount: updated.currentPaymentDue,
                  deletedAt: null,
                  status: { in: ["DRAFT", "PENDING_SIGNATURE"] },
                },
              })
            : null;

        if (!existingWaiver) {
          const waiver = await tx.lienWaiver.create({
            data: {
              tenantId,
              projectId: updated.projectId,
              vendorId: resolvedVendorId,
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

    if (status === "submitted") {
      await ensureApprovalRequest(tx as unknown as ApprovalMatrixDbClient, {
        tenantId,
        entityType: "PAYMENT_APPLICATION",
        entityId: id,
        projectId: existing.projectId,
        amount:
          toNum((updated as { netPayable?: unknown }).netPayable) > 0
            ? toNum((updated as { netPayable?: unknown }).netPayable)
            : toNum(updated.currentPaymentDue),
        currency: updated.currency,
        requestedBy: userId ?? null,
      });
    } else if (status === "rejected") {
      await closePendingApprovalRequest(
        tx as unknown as ApprovalMatrixDbClient,
        {
          tenantId,
          entityType: "PAYMENT_APPLICATION",
          entityId: id,
          outcome: "REJECTED",
          actorId: userId ?? null,
          comments: metadata?.notes,
        },
      );
    }

    return updated;
  });

  if (
    result &&
    typeof result === "object" &&
    "__approvalError" in result &&
    result.__approvalError
  ) {
    return {
      error: result.__approvalError,
      message: result.message,
    };
  }

  if (
    result &&
    typeof result === "object" &&
    "__pendingApprovalRequest" in result
  ) {
    return {
      data: {
        ...formatPayAppResponse(existing),
        approvalStatus: "PENDING_NEXT_STEP" as const,
        approvalRequest: result.__pendingApprovalRequest,
      },
    };
  }

  if (jobsToEnqueue.length > 0) {
    await Promise.all(
      jobsToEnqueue.map((job) => reportsQueue.add("generate-lien-waiver", job)),
    );
  }

  return { data: formatPayAppResponse(result as Record<string, unknown>) };
};

export const payPaymentApplication = async (
  id: string,
  tenantId: string,
  data: PayPaymentApplicationInput,
  userId?: string,
): Promise<PaymentApplicationOperationResult> => {
  const existing = await prisma.paymentApplication.findUnique({
    where: { id, tenantId },
    include: { lineItems: true },
  });

  if (!existing || existing.deletedAt) {
    return { error: "NOT_FOUND" as const };
  }

  if (existing.status === "paid") {
    return {
      error: "ALREADY_PAID" as const,
      message: `Payment application #${existing.applicationNumber} has already been marked as paid.`,
    };
  }

  const transitionCheck = validatePaymentApplicationTransition(
    existing.status,
    "paid",
  );
  if (!transitionCheck.valid) {
    return {
      error: "INVALID_STATUS_TRANSITION" as const,
      message: transitionCheck.error,
    };
  }

  const paymentReference =
    data.paymentReference?.trim() || data.checkNumber?.trim();
  if (!paymentReference) {
    return {
      error: "BAD_REQUEST" as const,
      message:
        "A payment reference or check number is required to record payment.",
    };
  }

  const paymentMethod = data.paymentMethod || "check";
  const paidAt = data.paymentDate ? new Date(data.paymentDate) : new Date();
  const dueAmountDec = MoneyDecimal.from(existing.currentPaymentDue).round(2);
  const paidAmountDec =
    data.amount !== undefined
      ? MoneyDecimal.from(data.amount).round(2)
      : dueAmountDec;
  const paidAmount = paidAmountDec.toNumber(2);

  const jobsToEnqueue: Array<{
    tenantId: string;
    projectId: string;
    waiverId: string;
    type: "UNCONDITIONAL";
    amount: number;
  }> = [];

  const result = await runInTransaction(async (tx) => {
    const updateResult = await tx.paymentApplication.updateMany({
      where: { id, tenantId, deletedAt: null, status: "approved" },
      data: {
        status: "paid",
        paidAt,
        paymentMethod,
        paymentReference,
      },
    });

    if (updateResult.count === 0) {
      throw new Error("CONFLICT_OR_NOT_FOUND");
    }

    const updated = await tx.paymentApplication.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { lineItems: true, subcontractor: true },
    });

    if (!updated) {
      throw new Error("NOT_FOUND");
    }

    // 1. General Ledger Accounting (FIN-01):
    // Payment Application approval already posted the authoritative DEBIT entry for the certified
    // currentPaymentDue. Posting a second DEBIT on payment disbursement caused duplicate expense
    // debits on the project ledger. Payment disbursement updates application status and records
    // payment audit metadata on the PaymentApplication entity without double-debiting the project ledger.

    // 2. Generate Unconditional Progress Lien Waiver if not already existing
    if (paidAmount > 0) {
      const resolvedVendorId = await resolveVendorForSubcontractor(
        tx,
        tenantId,
        updated.subcontractorId,
      );

      const existingUnconditionalWaiver =
        typeof tx?.lienWaiver?.findFirst === "function"
          ? await tx.lienWaiver.findFirst({
              where: {
                tenantId,
                projectId: updated.projectId,
                vendorId: resolvedVendorId,
                type: "UNCONDITIONAL",
                amount: paidAmount,
                deletedAt: null,
                status: { in: ["DRAFT", "PENDING_SIGNATURE"] },
              },
            })
          : null;

      if (!existingUnconditionalWaiver) {
        const unconditionalWaiver = await tx.lienWaiver.create({
          data: {
            tenantId,
            projectId: updated.projectId,
            vendorId: resolvedVendorId,
            type: "UNCONDITIONAL",
            status: "PENDING_SIGNATURE",
            amount: paidAmount,
          },
        });

        jobsToEnqueue.push({
          tenantId,
          projectId: updated.projectId,
          waiverId: unconditionalWaiver.id,
          type: "UNCONDITIONAL",
          amount: paidAmount,
        });
      }
    }

    return updated;
  });

  // Offload unconditional waiver generation to reportsQueue
  if (jobsToEnqueue.length > 0) {
    await Promise.all(
      jobsToEnqueue.map((job) => reportsQueue.add("generate-lien-waiver", job)),
    );
  }

  // Dispatch payment notification to PMs and Admins
  try {
    const tenantMemberships = await prisma.tenantMembership.findMany({
      where: { tenantId, role: { in: ["owner", "admin", "manager"] } },
      select: { userId: true },
    });
    const adminUserIds = tenantMemberships.map((m) => m.userId);

    if (adminUserIds.length > 0) {
      const { notifyUsers } =
        await import("@/common/integrations/notifications.js");
      await notifyUsers(prisma, {
        tenantId,
        actorId: userId,
        userIds: adminUserIds,
        type: "payment_application_paid",
        title: `Payment Application #${existing.applicationNumber} Paid`,
        message: `Payment of $${paidAmount.toLocaleString()} via ${paymentMethod} (${paymentReference}) recorded for App #${existing.applicationNumber}.`,
        link: `/projects/${existing.projectId}/payment-applications`,
        preferenceKey: "notifyDocumentApproval",
      });
    }
  } catch {
    // Non-blocking notification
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

export const generatePaymentApplicationPdf = async (
  id: string,
  tenantId: string,
) => {
  const payApp = await prisma.paymentApplication.findUnique({
    where: { id, tenantId },
    include: {
      project: {
        include: {
          tenant: { select: { name: true } },
          contacts: {
            where: {
              deletedAt: null,
              role: {
                in: [
                  "Owner",
                  "owner",
                  "Client",
                  "client",
                  "Developer",
                  "developer",
                ],
              },
            },
            orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
          },
        },
      },
      subcontractor: true,
      lineItems: true,
    },
  });

  if (!payApp || payApp.deletedAt) {
    return { error: "NOT_FOUND" as const };
  }

  // Resolve dynamic owner name from project directory contacts, tenant name, or fallback
  const ownerContact = payApp.project.contacts?.[0];
  const ownerName =
    ownerContact?.company ||
    ownerContact?.name ||
    payApp.project.tenant?.name ||
    "Project Owner";

  // Resolve dynamic submitting contractor name from subcontractor profile, tenant name, or fallback
  const contractorName =
    payApp.subcontractor?.companyName ||
    payApp.subcontractor?.contactName ||
    payApp.project.tenant?.name ||
    "General Contractor";

  // Setup basic standard fonts for pdfmake
  const fonts = {
    Helvetica: {
      normal: "Helvetica",
      bold: "Helvetica-Bold",
      italics: "Helvetica-Oblique",
      bolditalics: "Helvetica-BoldOblique",
    },
  };
  const printer = new (PdfPrinter as unknown as new (fonts: unknown) => {
    createPdfKitDocument: (docDefinition: unknown) => NodeJS.ReadableStream;
  })(fonts);

  const docDefinition: Record<string, unknown> = {
    defaultStyle: { font: "Helvetica", fontSize: 10 },
    content: [
      {
        text: "APPLICATION AND CERTIFICATE FOR PAYMENT",
        style: "header",
        alignment: "center",
        margin: [0, 0, 0, 20],
      },
      {
        columns: [
          {
            width: "50%",
            text: `TO OWNER: ${ownerName}\nPROJECT: ${payApp.project.name}\nAPPLICATION NO: ${payApp.applicationNumber}`,
          },
          {
            width: "50%",
            text: `FROM CONTRACTOR: ${contractorName}\nPERIOD TO: ${payApp.periodEnd.toISOString().split("T")[0]}\nPROJECT NOS: ${payApp.projectId.slice(0, 8)}`,
          },
        ],
        margin: [0, 0, 0, 20],
      },
      {
        text: "CONTRACTOR'S APPLICATION FOR PAYMENT",
        style: "subheader",
        margin: [0, 0, 0, 10],
      },
      {
        table: {
          widths: ["*", "20%"],
          body: [
            [
              "1. ORIGINAL CONTRACT SUM",
              `$${formatMoneyFixed(payApp.originalContractSum, 2)}`,
            ],
            [
              "2. Net change by Change Orders",
              `$${formatMoneyFixed(payApp.netChangeByChangeOrders, 2)}`,
            ],
            [
              "3. CONTRACT SUM TO DATE (Line 1 ± 2)",
              `$${formatMoneyFixed(payApp.contractSumToDate, 2)}`,
            ],
            [
              "4. TOTAL COMPLETED & STORED TO DATE",
              `$${formatMoneyFixed(payApp.totalCompletedAndStored, 2)}`,
            ],
            [
              `5. RETAINAGE (${toNum(payApp.retainagePercentage)}% of Completed Work)`,
              `$${formatMoneyFixed(payApp.totalRetainage, 2)}`,
            ],
            [
              "6. TOTAL EARNED LESS RETAINAGE (Line 4 Less Line 5 Total)",
              `$${formatMoneyFixed(payApp.totalEarnedLessRetainage, 2)}`,
            ],
            [
              "7. LESS PREVIOUS CERTIFICATES FOR PAYMENT",
              `$${formatMoneyFixed(payApp.lessPreviousCertificates, 2)}`,
            ],
            [
              "8. CURRENT PAYMENT DUE",
              `$${formatMoneyFixed(payApp.currentPaymentDue, 2)}`,
            ],
            [
              "9. BALANCE TO FINISH, INCLUDING RETAINAGE",
              `$${formatMoneyFixed(payApp.balanceToFinish, 2)}`,
            ],
          ],
        },
      },
      {
        text: "\nCONTINUATION SHEET",
        style: "subheader",
        margin: [0, 20, 0, 10],
      },
      {
        table: {
          headerRows: 1,
          widths: ["*", 60, 60, 60, 60, 50, 60, 60],
          body: [
            [
              "DESCRIPTION OF WORK",
              "SCHEDULED VALUE",
              "PREVIOUS COMPLETED",
              "COMPLETED THIS PERIOD",
              "PRESENTLY STORED",
              "% COMP",
              "BALANCE TO FINISH",
              "RETAINAGE",
            ],
            ...payApp.lineItems.map((li) => [
              li.description,
              formatMoneyFixed(li.scheduledValue, 2),
              formatMoneyFixed(li.workCompletedFromPrevious, 2),
              formatMoneyFixed(li.workCompletedThisPeriod, 2),
              formatMoneyFixed(li.materialsPresentlyStored, 2),
              formatMoneyFixed(li.percentageComplete, 1) + "%",
              formatMoneyFixed(li.balanceToFinish, 2),
              formatMoneyFixed(li.retainage, 2),
            ]),
          ],
        },
      },
    ],
    styles: {
      header: { fontSize: 18, bold: true },
      subheader: { fontSize: 14, bold: true },
    },
  };

  const pdfDoc = printer.createPdfKitDocument(docDefinition);

  return {
    data: {
      pdfDoc,
      filename: `Payment_Application_${payApp.applicationNumber}.pdf`,
    },
  };
};
