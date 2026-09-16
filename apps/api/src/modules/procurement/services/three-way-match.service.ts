import { prisma, runInTransaction } from "@pillar/database";
import { ledgerService } from "@/modules/finance/services/ledger.service.js";

function toNum(val: unknown): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === "number") return val;
  if (
    typeof val === "object" &&
    "toNumber" in val &&
    typeof (val as { toNumber: () => number }).toNumber === "function"
  ) {
    return (val as { toNumber: () => number }).toNumber();
  }
  return Number(val) || 0;
}

export interface CreateVendorInvoiceInput {
  projectId: string;
  purchaseOrderId: string;
  vendorId?: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate?: string;
  taxAmount?: number;
  lineItems: {
    poItemId?: string;
    description: string;
    quantityInvoiced: number;
    unitCostInvoiced: number;
  }[];
}

export const createVendorInvoice = async (
  tenantId: string,
  data: CreateVendorInvoiceInput,
) => {
  const po = await prisma.purchaseOrder.findFirst({
    where: { id: data.purchaseOrderId, tenantId, projectId: data.projectId },
    include: { items: true },
  });

  if (!po) {
    return { error: "PO_NOT_FOUND" };
  }

  const subtotal = data.lineItems.reduce(
    (acc, li) => acc + li.quantityInvoiced * li.unitCostInvoiced,
    0,
  );
  const taxAmount = data.taxAmount || 0;
  const totalAmount = subtotal + taxAmount;

  const invoice = await prisma.vendorInvoice.create({
    data: {
      tenantId,
      projectId: data.projectId,
      purchaseOrderId: data.purchaseOrderId,
      vendorId: data.vendorId || po.vendorId,
      invoiceNumber: data.invoiceNumber,
      invoiceDate: new Date(data.invoiceDate),
      dueDate: data.dueDate ? new Date(data.dueDate) : null,
      subtotal,
      taxAmount,
      totalAmount,
      matchStatus: "PENDING",
      lineItems: {
        create: data.lineItems.map((li) => ({
          tenantId,
          poItemId: li.poItemId || null,
          description: li.description,
          quantityInvoiced: li.quantityInvoiced,
          unitCostInvoiced: li.unitCostInvoiced,
          totalInvoiced: li.quantityInvoiced * li.unitCostInvoiced,
        })),
      },
    },
    include: { lineItems: true, purchaseOrder: true, vendor: true },
  });

  return { data: invoice };
};

export const getVendorInvoices = async (
  projectId: string,
  tenantId: string,
  query?: { purchaseOrderId?: string },
) => {
  const invoices = await prisma.vendorInvoice.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      ...(query?.purchaseOrderId
        ? { purchaseOrderId: query.purchaseOrderId }
        : {}),
    },
    include: {
      lineItems: true,
      purchaseOrder: { select: { id: true, poNumber: true, title: true } },
      vendor: { select: { id: true, companyName: true } },
      discrepancies: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return { data: invoices };
};

export const getVendorInvoicesByPO = async (
  purchaseOrderId: string,
  tenantId: string,
) => {
  const po = await prisma.purchaseOrder.findFirst({
    where: { id: purchaseOrderId, tenantId, deletedAt: null },
    select: { id: true, projectId: true },
  });

  if (!po) {
    return { error: "NOT_FOUND" as const };
  }

  const invoices = await prisma.vendorInvoice.findMany({
    where: { purchaseOrderId, tenantId, deletedAt: null },
    include: {
      lineItems: true,
      purchaseOrder: { select: { id: true, poNumber: true, title: true } },
      vendor: { select: { id: true, companyName: true } },
      discrepancies: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return { data: invoices };
};

export const getVendorInvoiceById = async (id: string, tenantId: string) => {
  const invoice = await prisma.vendorInvoice.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      lineItems: true,
      purchaseOrder: { include: { items: true } },
      vendor: true,
      discrepancies: true,
    },
  });

  if (!invoice) {
    return { error: "NOT_FOUND" };
  }

  return { data: invoice };
};

export const performThreeWayMatch = async (
  vendorInvoiceId: string,
  tenantId: string,
  userId: string,
) => {
  const invoice = await prisma.vendorInvoice.findFirst({
    where: { id: vendorInvoiceId, tenantId, deletedAt: null },
    include: {
      lineItems: true,
      purchaseOrder: { include: { items: true } },
    },
  });

  if (!invoice) {
    return { error: "NOT_FOUND" };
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

  // Compare each invoice line item against PO line items & receiving logs
  for (const invItem of invoice.lineItems) {
    const matchedPoItem = invItem.poItemId
      ? po.items.find((i) => i.id === invItem.poItemId)
      : po.items.find(
          (i) =>
            i.description.toLowerCase().trim() ===
            invItem.description.toLowerCase().trim(),
        );

    if (!matchedPoItem) {
      // Unapproved line item on invoice
      const varianceAmount = toNum(invItem.totalInvoiced);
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

    // 1. Price Variance Check (Invoiced Unit Price vs PO Unit Price)
    const expectedUnitPrice = toNum(matchedPoItem.unitCost);
    const actualUnitPrice = toNum(invItem.unitCostInvoiced);
    const priceDiff = actualUnitPrice - expectedUnitPrice;

    if (Math.abs(priceDiff) > 0.01) {
      const totalVariance = priceDiff * toNum(invItem.quantityInvoiced);
      discrepanciesToCreate.push({
        tenantId,
        projectId: invoice.projectId,
        purchaseOrderId: po.id,
        vendorInvoiceId: invoice.id,
        discrepancyType: "PRICE_VARIANCE",
        severity: totalVariance > 500 ? "HIGH" : "MEDIUM",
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
          score: Math.max(
            0,
            100 - Math.round((priceDiff / expectedUnitPrice) * 100),
          ),
          weight: 1.0,
          notes: `Unit price variance on invoice ${invoice.invoiceNumber}: expected $${expectedUnitPrice}, got $${actualUnitPrice}`,
          amountVariance: totalVariance,
          loggedBy: userId,
        });
      }
    }

    // 2. Quantity Mismatch Check (Invoiced Quantity vs Goods Received)
    const qtyReceived = toNum(matchedPoItem.quantityReceived || 0);
    const qtyInvoiced = toNum(invItem.quantityInvoiced);
    const qtyDiff = qtyInvoiced - qtyReceived;

    if (qtyDiff > 0.001) {
      const totalVariance = qtyDiff * expectedUnitPrice;
      discrepanciesToCreate.push({
        tenantId,
        projectId: invoice.projectId,
        purchaseOrderId: po.id,
        vendorInvoiceId: invoice.id,
        discrepancyType: "QUANTITY_MISMATCH",
        severity: totalVariance > 1000 ? "HIGH" : "MEDIUM",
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
            100 - Math.round((qtyDiff / (qtyReceived || 1)) * 50),
          ),
          weight: 1.2,
          notes: `Quantity invoiced exceeds received quantity on invoice ${invoice.invoiceNumber}`,
          amountVariance: totalVariance,
          loggedBy: userId,
        });
      }
    }
  }

  // Execute inside transaction
  const result = await runInTransaction(async (tx) => {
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

    const finalMatchStatus =
      discrepanciesToCreate.length > 0 ? "DISCREPANCY_FLAGGED" : "MATCHED";

    const updatedInvoice = await tx.vendorInvoice.update({
      where: { id: vendorInvoiceId },
      data: {
        matchStatus: finalMatchStatus,
        discrepancyReason:
          discrepanciesToCreate.length > 0
            ? `${discrepanciesToCreate.length} 3-way match discrepancy/discrepancies flagged.`
            : null,
      },
      include: { discrepancies: true, lineItems: true, purchaseOrder: true },
    });

    if (finalMatchStatus === "MATCHED") {
      // Record Financial Ledger DEBIT entry on 3-way matched approval
      await ledgerService.recordEntry(
        {
          tenantId,
          projectId: invoice.projectId,
          amount: invoice.totalAmount,
          entryType: "DEBIT",
          sourceCategory: "PURCHASE_ORDER",
          sourceId: po.id,
          description: `3-Way Match Verified Vendor Invoice ${invoice.invoiceNumber} for PO #${po.poNumber}`,
          recordedBy: userId,
        },
        tx,
      );
    }

    return updatedInvoice;
  });

  return { data: result };
};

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
    return { error: "NOT_FOUND" };
  }

  const updated = await runInTransaction(async (tx) => {
    await tx.receivingDiscrepancy.updateMany({
      where: { id: discrepancyId, tenantId, deletedAt: null },
      data: {
        status: resolution.status,
        resolutionNotes: resolution.notes || null,
        resolvedBy: userId,
        resolvedAt: new Date(),
      },
    });

    const updatedRecord = await tx.receivingDiscrepancy.findFirst({
      where: { id: discrepancyId, tenantId, deletedAt: null },
    });

    // Check if all discrepancies for the invoice are resolved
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
        await tx.vendorInvoice.updateMany({
          where: {
            id: discrepancy.vendorInvoiceId,
            tenantId,
            deletedAt: null,
          },
          data: { matchStatus: "APPROVED_WITH_VARIANCE" },
        });
      }
    }

    return updatedRecord;
  });

  return { data: updated };
};

export const getDiscrepancies = async (
  projectId: string,
  tenantId: string,
  query: { status?: string },
) => {
  const discrepancies = await prisma.receivingDiscrepancy.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      ...(query.status && { status: query.status }),
    },
    include: {
      purchaseOrder: { select: { id: true, poNumber: true, title: true } },
      vendorInvoice: { select: { id: true, invoiceNumber: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return { data: discrepancies };
};
