import { prisma, runInTransaction } from "@pillar/database";
import { sumMoney } from "@pillar/shared";
import { ledgerService } from "@/modules/finance/services/ledger.service.js";
import {
  computeTaxSummary,
  replaceEntityTaxLines,
  resolveTenantTaxProfile,
  type TaxDbClient,
} from "@/modules/finance/domain/tax-engine.rules.js";
import {
  calculateLineItemTotal,
  calculatePriceVarianceScore,
  isPurchaseOrderInvoiceable,
} from "@/modules/procurement/domain/purchase-order.rules.js";

type ThreeWayMatchErrorCode =
  | "NOT_FOUND"
  | "PO_NOT_FOUND"
  | "INVALID_STATE"
  | "CONFLICT"
  | "BAD_REQUEST";

class ThreeWayMatchTxError extends Error {
  constructor(
    public readonly code: ThreeWayMatchErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ThreeWayMatchTxError";
  }
}

function toNum(val: unknown): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (
    typeof val === "object" &&
    "toNumber" in val &&
    typeof (val as { toNumber: () => number }).toNumber === "function"
  ) {
    const parsed = (val as { toNumber: () => number }).toNumber();
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

function roundCurrency(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

function normalizePagination(query?: { page?: number; limit?: number }) {
  const rawPage = Number(query?.page ?? 1);
  const rawLimit = Number(query?.limit ?? 25);
  const page =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.min(Math.floor(rawLimit), 100)
      : 25;
  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

function isPrismaUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

function formatTxError(err: unknown) {
  if (err instanceof ThreeWayMatchTxError) {
    return { error: err.code, message: err.message };
  }
  throw err;
}

type ThreeWayMatchTxClient = NonNullable<
  Parameters<typeof ledgerService.recordEntry>[1]
>;

/**
 * Posts a general ledger debit for a vendor invoice approved through 3-way matching
 * (either cleanly MATCHED or APPROVED_WITH_VARIANCE after all discrepancies close).
 */
async function recordVendorInvoiceLedgerDebit(
  tx: ThreeWayMatchTxClient,
  params: {
    tenantId: string;
    projectId: string;
    purchaseOrderId: string;
    poNumber?: string | null;
    vendorInvoiceId: string;
    invoiceNumber: string;
    totalAmount: unknown;
    matchStatus: "MATCHED" | "APPROVED_WITH_VARIANCE";
    recordedBy: string;
    resolvedDiscrepancyId?: string;
    resolutionStatus?: "RESOLVED" | "WAIVED";
  },
) {
  const poLabel = params.poNumber || params.purchaseOrderId;
  const description =
    params.matchStatus === "APPROVED_WITH_VARIANCE"
      ? `3-Way Match Approved With Variance Vendor Invoice ${params.invoiceNumber} for PO #${poLabel}`
      : `3-Way Match Verified Vendor Invoice ${params.invoiceNumber} for PO #${poLabel}`;

  await ledgerService.recordEntry(
    {
      tenantId: params.tenantId,
      projectId: params.projectId,
      amount: toNum(params.totalAmount),
      entryType: "DEBIT",
      sourceCategory: "PURCHASE_ORDER",
      sourceId: params.purchaseOrderId,
      description,
      metadata: {
        vendorInvoiceId: params.vendorInvoiceId,
        invoiceNumber: params.invoiceNumber,
        matchStatus: params.matchStatus,
        ...(params.resolvedDiscrepancyId
          ? { resolvedDiscrepancyId: params.resolvedDiscrepancyId }
          : {}),
        ...(params.resolutionStatus
          ? { resolutionStatus: params.resolutionStatus }
          : {}),
      },
      recordedBy: params.recordedBy,
    },
    tx,
  );
}

export interface CreateVendorInvoiceInput {
  projectId: string;
  purchaseOrderId: string;
  vendorId?: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate?: string;
  taxProfileId?: string | null;
  taxAmount?: number;
  withholdingRate?: number;
  lineItems: {
    poItemId?: string;
    description: string;
    quantityInvoiced: number;
    unitCostInvoiced: number;
  }[];
}

/**
 * Creates a vendor invoice against an invoiceable purchase order with tenant FK checks and line-item totals.
 */
export const createVendorInvoice = async (
  tenantId: string,
  data: CreateVendorInvoiceInput,
) => {
  if (!data.lineItems || data.lineItems.length === 0) {
    return {
      error: "BAD_REQUEST" as const,
      message: "At least one invoice line item is required",
    };
  }

  const po = await prisma.purchaseOrder.findFirst({
    where: {
      id: data.purchaseOrderId,
      tenantId,
      projectId: data.projectId,
      deletedAt: null,
    },
    include: {
      items: { where: { deletedAt: null } },
    },
  });

  if (!po) {
    return { error: "PO_NOT_FOUND" as const };
  }

  if (!isPurchaseOrderInvoiceable(po.status)) {
    return {
      error: "INVALID_STATE" as const,
      message: `Purchase order in '${po.status}' status cannot be invoiced`,
    };
  }

  if (data.vendorId) {
    const vendor = await prisma.vendor.findFirst({
      where: { id: data.vendorId, tenantId, deletedAt: null },
      select: { id: true },
    });

    if (!vendor) {
      return {
        error: "BAD_REQUEST" as const,
        message: "Referenced vendor was not found in this tenant",
      };
    }
  }

  const activePoItemIds = new Set(po.items.map((item) => item.id));
  for (const li of data.lineItems) {
    if (li.poItemId && !activePoItemIds.has(li.poItemId)) {
      return {
        error: "BAD_REQUEST" as const,
        message: `Purchase order item '${li.poItemId}' does not belong to this purchase order`,
      };
    }
  }

  const preparedLineItems = data.lineItems.map((li) => {
    const totalInvoiced = calculateLineItemTotal(
      li.quantityInvoiced,
      li.unitCostInvoiced,
    );
    return {
      tenantId,
      poItemId: li.poItemId || null,
      description: li.description,
      quantityInvoiced: li.quantityInvoiced,
      unitCostInvoiced: li.unitCostInvoiced,
      totalInvoiced,
    };
  });

  const subtotal = sumMoney(
    preparedLineItems.map((li) => li.totalInvoiced),
    2,
  ).toNumber(2);

  const effectiveTaxProfileId =
    data.taxProfileId !== undefined
      ? data.taxProfileId
      : ((po as { taxProfileId?: string | null }).taxProfileId ?? null);

  const taxProfileResult = await resolveTenantTaxProfile(
    prisma as unknown as TaxDbClient,
    tenantId,
    effectiveTaxProfileId,
  );
  if (!taxProfileResult.found) {
    return {
      error: "BAD_REQUEST" as const,
      message: taxProfileResult.message,
    };
  }

  const taxSummary = computeTaxSummary({
    entityType: "VENDOR_INVOICE",
    subtotal,
    profile: taxProfileResult.profile,
    explicitTaxAmount: data.taxAmount,
    overrideWithholdingRate: data.withholdingRate,
  });

  try {
    const invoice = await runInTransaction(async (tx) => {
      const created = await tx.vendorInvoice.create({
        data: {
          tenantId,
          projectId: data.projectId,
          purchaseOrderId: data.purchaseOrderId,
          vendorId: data.vendorId || po.vendorId,
          invoiceNumber: data.invoiceNumber,
          invoiceDate: new Date(data.invoiceDate),
          dueDate: data.dueDate ? new Date(data.dueDate) : null,
          taxProfileId: taxSummary.taxProfileId,
          subtotal: taxSummary.subtotal,
          taxRate: taxSummary.indirectTaxRate,
          taxAmount: taxSummary.taxAmount,
          withholdingRate: taxSummary.withholdingRate,
          withholdingAmount: taxSummary.withholdingAmount,
          totalAmount: taxSummary.grossTotal,
          netPayable: taxSummary.netPayable,
          matchStatus: "PENDING",
          lineItems: {
            create: preparedLineItems,
          },
        },
        include: {
          lineItems: true,
          purchaseOrder: true,
          vendor: true,
        },
      });

      if (taxSummary.lines.length > 0 && created?.id) {
        await replaceEntityTaxLines(tx as unknown as TaxDbClient, {
          tenantId,
          entityType: "VENDOR_INVOICE",
          entityId: created.id,
          lines: taxSummary.lines,
        });
      }

      return created;
    });

    return { data: invoice };
  } catch (err) {
    if (isPrismaUniqueViolation(err)) {
      return {
        error: "CONFLICT" as const,
        message: `Invoice number '${data.invoiceNumber}' already exists for this purchase order`,
      };
    }
    throw err;
  }
};

/**
 * Lists vendor invoices for a project with tenant scoping, filtering, and pagination.
 */
export const getVendorInvoices = async (
  projectId: string,
  tenantId: string,
  query?: {
    purchaseOrderId?: string;
    matchStatus?: string;
    page?: number;
    limit?: number;
  },
) => {
  const { page, limit, skip } = normalizePagination(query);

  const where: Record<string, unknown> = {
    projectId,
    tenantId,
    deletedAt: null,
  };

  if (query?.purchaseOrderId) {
    where.purchaseOrderId = query.purchaseOrderId;
  }

  if (query?.matchStatus) {
    where.matchStatus = query.matchStatus;
  }

  const [invoices, totalRaw] = await Promise.all([
    prisma.vendorInvoice.findMany({
      where,
      include: {
        lineItems: true,
        purchaseOrder: { select: { id: true, poNumber: true, title: true } },
        vendor: { select: { id: true, companyName: true } },
        discrepancies: { where: { deletedAt: null } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.vendorInvoice.count({ where }),
  ]);

  const total = typeof totalRaw === "number" ? totalRaw : invoices.length;

  return {
    data: invoices,
    pagination: {
      total,
      page,
      limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
};

/**
 * Lists vendor invoices attached to a specific purchase order within the tenant.
 */
export const getVendorInvoicesByPO = async (
  purchaseOrderId: string,
  tenantId: string,
  query?: {
    matchStatus?: string;
    page?: number;
    limit?: number;
  },
) => {
  const po = await prisma.purchaseOrder.findFirst({
    where: { id: purchaseOrderId, tenantId, deletedAt: null },
    select: { id: true, projectId: true },
  });

  if (!po) {
    return { error: "NOT_FOUND" as const };
  }

  const { page, limit, skip } = normalizePagination(query);

  const where: Record<string, unknown> = {
    purchaseOrderId,
    tenantId,
    deletedAt: null,
  };

  if (query?.matchStatus) {
    where.matchStatus = query.matchStatus;
  }

  const [invoices, totalRaw] = await Promise.all([
    prisma.vendorInvoice.findMany({
      where,
      include: {
        lineItems: true,
        purchaseOrder: { select: { id: true, poNumber: true, title: true } },
        vendor: { select: { id: true, companyName: true } },
        discrepancies: { where: { deletedAt: null } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.vendorInvoice.count({ where }),
  ]);

  const total = typeof totalRaw === "number" ? totalRaw : invoices.length;

  return {
    data: invoices,
    pagination: {
      total,
      page,
      limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
};

/**
 * Fetches a single vendor invoice by ID within the tenant with active children.
 */
export const getVendorInvoiceById = async (id: string, tenantId: string) => {
  const invoice = await prisma.vendorInvoice.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      lineItems: true,
      purchaseOrder: {
        include: {
          items: {
            where: { deletedAt: null },
            orderBy: { sortOrder: "asc" },
          },
        },
      },
      vendor: true,
      discrepancies: { where: { deletedAt: null } },
    },
  });

  if (!invoice) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: invoice };
};

/**
 * Performs 3-way match verification against PO line items and receiving logs with atomic state transitions.
 */
export const performThreeWayMatch = async (
  vendorInvoiceId: string,
  tenantId: string,
  userId: string,
  expectedPurchaseOrderId?: string,
) => {
  const invoice = await prisma.vendorInvoice.findFirst({
    where: { id: vendorInvoiceId, tenantId, deletedAt: null },
    include: {
      lineItems: true,
      purchaseOrder: {
        include: {
          items: { where: { deletedAt: null } },
        },
      },
    },
  });

  if (!invoice || !invoice.purchaseOrder || invoice.purchaseOrder.deletedAt) {
    return { error: "NOT_FOUND" as const };
  }

  if (
    expectedPurchaseOrderId &&
    invoice.purchaseOrderId !== expectedPurchaseOrderId
  ) {
    return { error: "NOT_FOUND" as const };
  }

  if (invoice.matchStatus !== "PENDING") {
    return {
      error: "INVALID_STATE" as const,
      message: `Three-way match already ran for invoice in '${invoice.matchStatus}' status`,
    };
  }

  const po = invoice.purchaseOrder;
  const discrepanciesToCreate: Array<{
    tenantId: string;
    projectId: string;
    purchaseOrderId: string;
    vendorInvoiceId: string;
    discrepancyType: string;
    severity: string;
    status: string;
    expectedValue: number;
    actualValue: number;
    varianceAmount: number;
  }> = [];

  const performanceLogsToCreate: Array<{
    tenantId: string;
    vendorId: string;
    purchaseOrderId: string;
    category: string;
    score: number;
    weight: number;
    notes: string;
    amountVariance: number;
    loggedBy: string;
  }> = [];

  for (const invItem of invoice.lineItems) {
    const matchedPoItem = invItem.poItemId
      ? po.items.find((i) => i.id === invItem.poItemId)
      : po.items.find(
          (i) =>
            i.description.toLowerCase().trim() ===
            invItem.description.toLowerCase().trim(),
        );

    if (!matchedPoItem) {
      const varianceAmount = roundCurrency(toNum(invItem.totalInvoiced));
      discrepanciesToCreate.push({
        tenantId,
        projectId: invoice.projectId,
        purchaseOrderId: po.id,
        vendorInvoiceId: invoice.id,
        discrepancyType: "UNAPPROVED_ITEM",
        severity: "HIGH",
        status: "OPEN",
        expectedValue: 0,
        actualValue: varianceAmount,
        varianceAmount,
      });

      if (invoice.vendorId) {
        performanceLogsToCreate.push({
          tenantId,
          vendorId: invoice.vendorId,
          purchaseOrderId: po.id,
          category: "unapproved_item",
          score: 40,
          weight: 1.5,
          notes: `Unapproved item on invoice ${invoice.invoiceNumber}: ${invItem.description}`,
          amountVariance: varianceAmount,
          loggedBy: userId,
        });
      }
      continue;
    }

    const expectedUnitPrice = toNum(matchedPoItem.unitCost);
    const actualUnitPrice = toNum(invItem.unitCostInvoiced);
    const priceDiff = actualUnitPrice - expectedUnitPrice;

    if (Math.abs(priceDiff) > 0.01) {
      const totalVariance = roundCurrency(
        priceDiff * toNum(invItem.quantityInvoiced),
      );
      discrepanciesToCreate.push({
        tenantId,
        projectId: invoice.projectId,
        purchaseOrderId: po.id,
        vendorInvoiceId: invoice.id,
        discrepancyType: "PRICE_VARIANCE",
        severity: Math.abs(totalVariance) > 500 ? "HIGH" : "MEDIUM",
        status: "OPEN",
        expectedValue: expectedUnitPrice,
        actualValue: actualUnitPrice,
        varianceAmount: totalVariance,
      });

      if (invoice.vendorId) {
        performanceLogsToCreate.push({
          tenantId,
          vendorId: invoice.vendorId,
          purchaseOrderId: po.id,
          category: "price_variance",
          score: calculatePriceVarianceScore(
            expectedUnitPrice,
            actualUnitPrice,
          ),
          weight: 1.0,
          notes: `Unit price variance on invoice ${invoice.invoiceNumber}: expected $${expectedUnitPrice}, got $${actualUnitPrice}`,
          amountVariance: totalVariance,
          loggedBy: userId,
        });
      }
    }

    const qtyReceived = toNum(matchedPoItem.quantityReceived);
    const qtyInvoiced = toNum(invItem.quantityInvoiced);
    const qtyDiff = qtyInvoiced - qtyReceived;

    if (qtyDiff > 0.001) {
      const totalVariance = roundCurrency(qtyDiff * expectedUnitPrice);
      discrepanciesToCreate.push({
        tenantId,
        projectId: invoice.projectId,
        purchaseOrderId: po.id,
        vendorInvoiceId: invoice.id,
        discrepancyType: "QUANTITY_MISMATCH",
        severity: Math.abs(totalVariance) > 1000 ? "HIGH" : "MEDIUM",
        status: "OPEN",
        expectedValue: qtyReceived,
        actualValue: qtyInvoiced,
        varianceAmount: totalVariance,
      });

      if (invoice.vendorId) {
        performanceLogsToCreate.push({
          tenantId,
          vendorId: invoice.vendorId,
          purchaseOrderId: po.id,
          category: "quantity_mismatch",
          score: Math.max(
            0,
            100 - Math.round((qtyDiff / Math.max(qtyReceived, 1)) * 50),
          ),
          weight: 1.2,
          notes: `Quantity invoiced exceeds received quantity on invoice ${invoice.invoiceNumber}`,
          amountVariance: totalVariance,
          loggedBy: userId,
        });
      }
    }
  }

  try {
    const result = await runInTransaction(async (tx) => {
      const finalMatchStatus =
        discrepanciesToCreate.length > 0 ? "DISCREPANCY_FLAGGED" : "MATCHED";

      const invoiceUpdate = await tx.vendorInvoice.updateMany({
        where: {
          id: vendorInvoiceId,
          tenantId,
          deletedAt: null,
          matchStatus: "PENDING",
        },
        data: {
          matchStatus: finalMatchStatus,
          discrepancyReason:
            discrepanciesToCreate.length > 0
              ? `${discrepanciesToCreate.length} 3-way match discrepancy/discrepancies flagged.`
              : null,
        },
      });

      if (invoiceUpdate.count === 0) {
        throw new ThreeWayMatchTxError(
          "CONFLICT",
          "Vendor invoice match status was modified concurrently",
        );
      }

      if (discrepanciesToCreate.length > 0) {
        await tx.receivingDiscrepancy.createMany({
          data: discrepanciesToCreate,
        });
      }

      if (performanceLogsToCreate.length > 0) {
        await tx.vendorPerformanceLog.createMany({
          data: performanceLogsToCreate,
        });
      }

      if (finalMatchStatus === "MATCHED") {
        await recordVendorInvoiceLedgerDebit(tx, {
          tenantId,
          projectId: invoice.projectId,
          purchaseOrderId: po.id,
          poNumber: po.poNumber,
          vendorInvoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          totalAmount: invoice.totalAmount,
          matchStatus: "MATCHED",
          recordedBy: userId,
        });
      }

      const updatedInvoice = await tx.vendorInvoice.findFirst({
        where: { id: vendorInvoiceId, tenantId, deletedAt: null },
        include: {
          discrepancies: { where: { deletedAt: null } },
          lineItems: true,
          purchaseOrder: true,
        },
      });

      if (!updatedInvoice) {
        throw new ThreeWayMatchTxError("NOT_FOUND", "Vendor invoice not found");
      }

      return updatedInvoice;
    });

    return { data: result };
  } catch (err) {
    return formatTxError(err);
  }
};

/**
 * Resolves or waives an open receiving discrepancy and auto-approves the parent invoice when all discrepancies close.
 */
export const resolveDiscrepancy = async (
  discrepancyId: string,
  tenantId: string,
  userId: string,
  resolution: { status: "RESOLVED" | "WAIVED"; notes?: string },
) => {
  const discrepancy = await prisma.receivingDiscrepancy.findFirst({
    where: { id: discrepancyId, tenantId, deletedAt: null },
  });

  if (!discrepancy) {
    return { error: "NOT_FOUND" as const };
  }

  if (discrepancy.status === "RESOLVED" || discrepancy.status === "WAIVED") {
    return {
      error: "INVALID_STATE" as const,
      message: `Discrepancy is already in '${discrepancy.status}' status`,
    };
  }

  try {
    const updated = await runInTransaction(async (tx) => {
      const updateResult = await tx.receivingDiscrepancy.updateMany({
        where: {
          id: discrepancyId,
          tenantId,
          deletedAt: null,
          ...(discrepancy.status ? { status: discrepancy.status } : {}),
        },
        data: {
          status: resolution.status,
          resolutionNotes: resolution.notes || null,
          resolvedBy: userId,
          resolvedAt: new Date(),
        },
      });

      if (updateResult.count === 0) {
        throw new ThreeWayMatchTxError(
          "CONFLICT",
          "Discrepancy was already resolved or modified concurrently",
        );
      }

      const updatedRecord = await tx.receivingDiscrepancy.findFirst({
        where: { id: discrepancyId, tenantId, deletedAt: null },
      });

      if (!updatedRecord) {
        throw new ThreeWayMatchTxError("NOT_FOUND", "Discrepancy not found");
      }

      if (discrepancy.vendorInvoiceId) {
        const openRemaining = await tx.receivingDiscrepancy.count({
          where: {
            vendorInvoiceId: discrepancy.vendorInvoiceId,
            tenantId,
            deletedAt: null,
            status: { in: ["OPEN", "UNDER_REVIEW"] },
          },
        });

        if (openRemaining === 0) {
          const invoiceUpdate = await tx.vendorInvoice.updateMany({
            where: {
              id: discrepancy.vendorInvoiceId,
              tenantId,
              deletedAt: null,
              matchStatus: "DISCREPANCY_FLAGGED",
            },
            data: { matchStatus: "APPROVED_WITH_VARIANCE" },
          });

          // FIN-02: Only the transaction that atomically transitions the invoice from
          // DISCREPANCY_FLAGGED -> APPROVED_WITH_VARIANCE posts the general ledger debit,
          // preventing both ledger orphanage and duplicate posting under concurrency.
          if (invoiceUpdate.count > 0) {
            const invoice = await tx.vendorInvoice.findFirst({
              where: {
                id: discrepancy.vendorInvoiceId,
                tenantId,
                deletedAt: null,
              },
              include: {
                purchaseOrder: {
                  select: { id: true, poNumber: true },
                },
              },
            });

            if (!invoice) {
              throw new ThreeWayMatchTxError(
                "NOT_FOUND",
                "Vendor invoice not found during ledger posting",
              );
            }

            await recordVendorInvoiceLedgerDebit(tx, {
              tenantId,
              projectId: invoice.projectId,
              purchaseOrderId: invoice.purchaseOrderId,
              poNumber: invoice.purchaseOrder?.poNumber,
              vendorInvoiceId: invoice.id,
              invoiceNumber: invoice.invoiceNumber,
              totalAmount: invoice.totalAmount,
              matchStatus: "APPROVED_WITH_VARIANCE",
              recordedBy: userId,
              resolvedDiscrepancyId: discrepancyId,
              resolutionStatus: resolution.status,
            });
          }
        }
      }

      return updatedRecord;
    });

    return { data: updated };
  } catch (err) {
    return formatTxError(err);
  }
};

/**
 * Lists receiving discrepancies for a project with tenant scoping, filtering, and pagination.
 */
export const getDiscrepancies = async (
  projectId: string,
  tenantId: string,
  query: {
    status?: string;
    severity?: string;
    discrepancyType?: string;
    purchaseOrderId?: string;
    page?: number;
    limit?: number;
  },
) => {
  const { page, limit, skip } = normalizePagination(query);

  const where: Record<string, unknown> = {
    projectId,
    tenantId,
    deletedAt: null,
  };

  if (query.status) {
    where.status = query.status;
  }

  if (query.severity) {
    where.severity = query.severity;
  }

  if (query.discrepancyType) {
    where.discrepancyType = query.discrepancyType;
  }

  if (query.purchaseOrderId) {
    where.purchaseOrderId = query.purchaseOrderId;
  }

  const [discrepancies, totalRaw] = await Promise.all([
    prisma.receivingDiscrepancy.findMany({
      where,
      include: {
        purchaseOrder: { select: { id: true, poNumber: true, title: true } },
        vendorInvoice: { select: { id: true, invoiceNumber: true } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.receivingDiscrepancy.count({ where }),
  ]);

  const total = typeof totalRaw === "number" ? totalRaw : discrepancies.length;

  return {
    data: discrepancies,
    pagination: {
      total,
      page,
      limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
};
