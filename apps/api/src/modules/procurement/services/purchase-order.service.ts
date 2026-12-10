import { prisma, runInTransaction } from "@pillar/database";
import {
  MoneyDecimal,
  percentOfMoney,
  toMoneyNumber,
  type CreatePurchaseOrderInput,
  type CreatePurchaseOrderItemInput,
  type UpdatePurchaseOrderInput,
  type UpdatePurchaseOrderItemInput,
} from "@pillar/shared";
import { reportsQueue } from "@/common/queues.js";
import { generateSequence } from "@/common/utils/sequence.util.js";
import { recalculateBudgetItemCommittedCost } from "@/modules/budget/services/budget-recalc.service.js";
import { ledgerService } from "@/modules/finance/services/ledger.service.js";
import {
  closePendingApprovalRequest,
  ensureApprovalRequest,
  evaluateOrAdvanceApprovalMatrix,
  type ApprovalMatrixDbClient,
} from "@/common/services/approval-matrix.service.js";
import {
  computeTaxSummary,
  replaceEntityTaxLines,
  resolveTenantTaxProfile,
  type TaxDbClient,
  type TaxProfileRuleInput,
} from "@/modules/finance/domain/tax-engine.rules.js";
import {
  calculateLineItemTotal,
  calculatePurchaseOrderTotals,
  isPurchaseOrderDeletable,
  isPurchaseOrderEditable,
  isPurchaseOrderReceivable,
  validatePurchaseOrderTransition,
} from "@/modules/procurement/domain/purchase-order.rules.js";

const DEFAULT_PO_RETAINAGE_PERCENT = 10;
const QUANTITY_EPSILON = 0.0001;

type PoErrorCode =
  | "NOT_FOUND"
  | "ITEM_NOT_FOUND"
  | "INVALID_STATE"
  | "CONFLICT"
  | "BAD_REQUEST"
  | "SOD_VIOLATION"
  | "APPROVAL_ROLE_REQUIRED";

class PurchaseOrderTxError extends Error {
  constructor(
    public readonly code: PoErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "PurchaseOrderTxError";
  }
}

type PrismaTx = Parameters<Parameters<typeof runInTransaction>[0]>[0];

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

function formatPoTxError(err: unknown) {
  if (err instanceof PurchaseOrderTxError) {
    return { error: err.code, message: err.message };
  }
  throw err;
}

async function validateRelatedPoEntities(params: {
  tenantId: string;
  projectId: string;
  verifyProject?: boolean;
  vendorId?: string | null;
  budgetItemId?: string | null;
  changeOrderId?: string | null;
}): Promise<
  | {
      ok: false;
      error: "BAD_REQUEST";
      message: string;
    }
  | {
      ok: true;
      vendor: {
        id: string;
        companyName: string;
        email: string | null;
        phone: string | null;
        paymentTerms: string;
      } | null;
    }
> {
  const {
    tenantId,
    projectId,
    verifyProject = false,
    vendorId,
    budgetItemId,
    changeOrderId,
  } = params;

  if (verifyProject) {
    const project = await prisma.project.findFirst({
      where: { id: projectId, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!project) {
      return {
        ok: false,
        error: "BAD_REQUEST" as const,
        message: "Referenced project was not found in this tenant",
      };
    }
  }

  let vendor: {
    id: string;
    companyName: string;
    email: string | null;
    phone: string | null;
    paymentTerms: string;
  } | null = null;

  if (vendorId) {
    vendor = await prisma.vendor.findFirst({
      where: { id: vendorId, tenantId, deletedAt: null },
      select: {
        id: true,
        companyName: true,
        email: true,
        phone: true,
        paymentTerms: true,
      },
    });
    if (!vendor) {
      return {
        ok: false,
        error: "BAD_REQUEST" as const,
        message: "Referenced vendor was not found in this tenant",
      };
    }
  }

  if (budgetItemId) {
    const budgetItem = await prisma.budgetItem.findFirst({
      where: { id: budgetItemId, tenantId, projectId, deletedAt: null },
      select: { id: true },
    });
    if (!budgetItem) {
      return {
        ok: false,
        error: "BAD_REQUEST" as const,
        message: "Referenced budget item does not belong to this project",
      };
    }
  }

  if (changeOrderId) {
    const changeOrder = await prisma.changeOrder.findFirst({
      where: { id: changeOrderId, tenantId, projectId, deletedAt: null },
      select: { id: true },
    });
    if (!changeOrder) {
      return {
        ok: false,
        error: "BAD_REQUEST" as const,
        message: "Referenced change order does not belong to this project",
      };
    }
  }

  return { ok: true, vendor };
}

async function computeLivePoTotalsTx(
  tx: PrismaTx,
  purchaseOrderId: string,
  tenantId: string,
  taxRate: number,
  shippingCost: number,
  taxProfileId?: string | null,
) {
  const liveItems = await tx.purchaseOrderItem.findMany({
    where: { purchaseOrderId, tenantId, deletedAt: null },
    select: { quantity: true, unitCost: true },
  });

  const baseTotals = calculatePurchaseOrderTotals({
    items: liveItems.map((item) => ({
      quantity: toNum(item.quantity),
      unitCost: toNum(item.unitCost),
    })),
    taxRate,
    shippingCost,
  });

  let profile: TaxProfileRuleInput | null = null;
  if (taxProfileId) {
    const resolved = await resolveTenantTaxProfile(
      tx as unknown as TaxDbClient,
      tenantId,
      taxProfileId,
    );
    if (resolved.found) {
      profile = resolved.profile;
    }
  }

  const taxSummary = computeTaxSummary({
    entityType: "PURCHASE_ORDER",
    subtotal: baseTotals.subtotal,
    shippingCost: baseTotals.shippingCost,
    profile,
    overrideIndirectTaxRate: profile
      ? undefined
      : MoneyDecimal.from(taxRate).times(100).toNumber(4),
  });

  const effectiveTaxRate = profile
    ? MoneyDecimal.from(taxSummary.indirectTaxRate).div(100, 4).toNumber(4)
    : taxRate;

  return {
    subtotal: taxSummary.subtotal,
    shippingCost: taxSummary.shippingCost,
    taxRate: effectiveTaxRate,
    taxAmount: taxSummary.taxAmount,
    withholdingAmount: taxSummary.withholdingAmount,
    totalAmount: taxSummary.grossTotal,
    netPayable: taxSummary.netPayable,
    taxLines: taxSummary.lines,
  };
}

function buildWhitelistedPoUpdateData(data: UpdatePurchaseOrderInput) {
  const updateFields: Record<string, unknown> = {};

  if (data.vendorId !== undefined) updateFields.vendorId = data.vendorId;
  if (data.vendorName !== undefined) updateFields.vendorName = data.vendorName;
  if (data.title !== undefined) updateFields.title = data.title;
  if (data.description !== undefined) {
    updateFields.description = data.description;
  }
  if (data.currency !== undefined) updateFields.currency = data.currency;
  if (data.budgetItemId !== undefined) {
    updateFields.budgetItemId = data.budgetItemId;
  }
  if (data.changeOrderId !== undefined) {
    updateFields.changeOrderId = data.changeOrderId;
  }
  if (data.taxProfileId !== undefined) {
    updateFields.taxProfileId = data.taxProfileId;
  }
  if (data.taxRate !== undefined) updateFields.taxRate = data.taxRate;
  if (data.shippingCost !== undefined) {
    updateFields.shippingCost = data.shippingCost;
  }
  if (data.expectedDelivery !== undefined) {
    updateFields.expectedDelivery = data.expectedDelivery;
  }
  if (data.shipToAddress !== undefined) {
    updateFields.shipToAddress = data.shipToAddress;
  }
  if (data.notes !== undefined) updateFields.notes = data.notes;

  return updateFields;
}

function buildWhitelistedPoItemUpdateData(
  data: UpdatePurchaseOrderItemInput,
  existingItem: { quantity: unknown; unitCost: unknown },
) {
  const updateFields: Record<string, unknown> = {};

  if (data.description !== undefined) {
    updateFields.description = data.description;
  }
  if (data.category !== undefined) updateFields.category = data.category;
  if (data.unit !== undefined) updateFields.unit = data.unit;
  if (data.notes !== undefined) updateFields.notes = data.notes;
  if (data.sortOrder !== undefined) updateFields.sortOrder = data.sortOrder;

  const quantity =
    data.quantity !== undefined
      ? Number(data.quantity)
      : toNum(existingItem.quantity);
  const unitCost =
    data.unitCost !== undefined
      ? Number(data.unitCost)
      : toNum(existingItem.unitCost);

  if (data.quantity !== undefined) updateFields.quantity = quantity;
  if (data.unitCost !== undefined) updateFields.unitCost = unitCost;
  updateFields.totalCost = calculateLineItemTotal(quantity, unitCost);

  return updateFields;
}

/**
 * Lists purchase orders for a project with tenant scoping, filtering, and pagination.
 */
export const getPurchaseOrders = async (
  projectId: string,
  tenantId: string,
  query: {
    status?: string;
    vendorId?: string;
    search?: string;
    page?: number;
    limit?: number;
  },
) => {
  const { status, vendorId, search } = query;
  const { page, limit, skip } = normalizePagination(query);

  const where: Record<string, unknown> = {
    tenantId,
    projectId,
    deletedAt: null,
  };

  if (status) {
    where.status = status;
  }

  if (vendorId) {
    where.vendorId = vendorId;
  }

  if (search && search.trim()) {
    const trimmed = search.trim();
    where.OR = [
      { poNumber: { contains: trimmed, mode: "insensitive" } },
      { title: { contains: trimmed, mode: "insensitive" } },
      { vendorName: { contains: trimmed, mode: "insensitive" } },
    ];
  }

  const [purchaseOrders, totalRaw] = await Promise.all([
    prisma.purchaseOrder.findMany({
      where,
      include: {
        vendor: {
          select: { id: true, companyName: true, contactName: true },
        },
        requester: {
          select: { id: true, name: true, email: true },
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.purchaseOrder.count({ where }),
  ]);

  const total = typeof totalRaw === "number" ? totalRaw : purchaseOrders.length;

  return {
    data: purchaseOrders,
    pagination: {
      total,
      page,
      limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
};

/**
 * Fetches a single purchase order by ID within the tenant with active child relations.
 */
export const getPurchaseOrderById = async (id: string, tenantId: string) => {
  const purchaseOrder = await prisma.purchaseOrder.findFirst({
    where: {
      id,
      tenantId,
      deletedAt: null,
    },
    include: {
      items: {
        orderBy: { sortOrder: "asc" },
        where: { deletedAt: null },
      },
      statusHistory: {
        orderBy: { createdAt: "desc" },
        where: { deletedAt: null },
      },
      vendor: true,
      requester: {
        select: { id: true, name: true, email: true },
      },
      approvedBy: {
        select: { id: true, name: true, email: true },
      },
      budgetItem: {
        select: { id: true, category: true, description: true },
      },
      changeOrder: {
        select: { id: true, coNumber: true, title: true },
      },
    },
  });

  if (!purchaseOrder) {
    return { error: "NOT_FOUND" as const };
  }

  return { data: purchaseOrder };
};

/**
 * Creates a draft purchase order with verified tenant foreign keys and authoritative totals.
 */
export const createPurchaseOrder = async (
  params: CreatePurchaseOrderInput & {
    tenantId: string;
    userId: string;
  },
) => {
  const { tenantId, userId, items, ...data } = params;

  const relationCheck = await validateRelatedPoEntities({
    tenantId,
    projectId: data.projectId,
    verifyProject: true,
    vendorId: data.vendorId,
    budgetItemId: data.budgetItemId,
    changeOrderId: data.changeOrderId,
  });

  if (!relationCheck.ok) {
    return {
      error: relationCheck.error,
      message: relationCheck.message,
    };
  }

  const taxProfileResult = await resolveTenantTaxProfile(
    prisma as unknown as TaxDbClient,
    tenantId,
    data.taxProfileId,
  );
  if (!taxProfileResult.found) {
    return {
      error: "BAD_REQUEST" as const,
      message: taxProfileResult.message,
    };
  }

  const normalizedItems = (items ?? []).map(
    (item: CreatePurchaseOrderItemInput, index: number) => ({
      description: String(item.description),
      category: String(item.category),
      quantity: Number(item.quantity),
      unit: String(item.unit),
      unitCost: Number(item.unitCost),
      totalCost: calculateLineItemTotal(
        Number(item.quantity),
        Number(item.unitCost),
      ),
      notes: item.notes ?? null,
      sortOrder: item.sortOrder ?? index,
    }),
  );

  const baseTotals = calculatePurchaseOrderTotals({
    items: normalizedItems,
    taxRate: toNum(data.taxRate),
    shippingCost: toNum(data.shippingCost),
  });

  const taxSummary = computeTaxSummary({
    entityType: "PURCHASE_ORDER",
    subtotal: baseTotals.subtotal,
    shippingCost: baseTotals.shippingCost,
    profile: taxProfileResult.profile,
    overrideIndirectTaxRate: taxProfileResult.profile
      ? undefined
      : MoneyDecimal.from(toNum(data.taxRate)).times(100).toNumber(4),
  });

  const effectiveTaxRate = taxProfileResult.profile
    ? MoneyDecimal.from(taxSummary.indirectTaxRate).div(100, 4).toNumber(4)
    : toNum(data.taxRate);

  const purchaseOrder = await runInTransaction(async (tx) => {
    const poNumber = await generateSequence(tx, data.projectId, "PO", "PO", 3);

    const po = await tx.purchaseOrder.create({
      data: {
        tenantId,
        projectId: data.projectId,
        vendorId: data.vendorId ?? null,
        vendorName:
          data.vendorName ?? relationCheck.vendor?.companyName ?? null,
        vendorEmail: relationCheck.vendor?.email ?? null,
        vendorPhone: relationCheck.vendor?.phone ?? null,
        title: String(data.title),
        description: data.description ?? null,
        currency: data.currency,
        budgetItemId: data.budgetItemId ?? null,
        changeOrderId: data.changeOrderId ?? null,
        taxProfileId: taxSummary.taxProfileId,
        taxRate: effectiveTaxRate,
        shippingCost: taxSummary.shippingCost,
        paymentTerms: relationCheck.vendor?.paymentTerms ?? "net_30",
        expectedDelivery: data.expectedDelivery ?? null,
        shippingAddress: data.shipToAddress ?? null,
        notes: data.notes ?? null,
        poNumber,
        requestedBy: userId,
        status: "draft",
        subtotal: taxSummary.subtotal,
        taxAmount: taxSummary.taxAmount,
        withholdingAmount: taxSummary.withholdingAmount,
        netPayable: taxSummary.netPayable,
        totalAmount: taxSummary.grossTotal,
        items:
          normalizedItems.length > 0
            ? {
                create: normalizedItems.map((item) => ({
                  ...item,
                  tenantId,
                })),
              }
            : undefined,
      },
      include: {
        items: {
          where: { deletedAt: null },
          orderBy: { sortOrder: "asc" },
        },
      },
    });

    if (taxSummary.lines.length > 0 && po?.id) {
      await replaceEntityTaxLines(tx as unknown as TaxDbClient, {
        tenantId,
        entityType: "PURCHASE_ORDER",
        entityId: po.id,
        lines: taxSummary.lines,
      });
    }

    await tx.purchaseOrderStatusHistory.create({
      data: {
        tenantId,
        purchaseOrderId: po.id,
        fromStatus: "",
        toStatus: "draft",
        changedBy: userId,
        notes: "Initial draft created",
      },
    });

    if (po.budgetItemId) {
      await recalculateBudgetItemCommittedCost(tx, po.budgetItemId, tenantId);
    }

    return po;
  });

  return { data: purchaseOrder };
};

/**
 * Updates editable purchase order fields and recalculates totals from live database line items.
 */
export const updatePurchaseOrder = async (
  id: string,
  tenantId: string,
  data: UpdatePurchaseOrderInput,
) => {
  const existing = await prisma.purchaseOrder.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  if (!isPurchaseOrderEditable(existing.status)) {
    return {
      error: "INVALID_STATE" as const,
      message: `Purchase order in '${existing.status}' status cannot be edited`,
    };
  }

  const relationCheck = await validateRelatedPoEntities({
    tenantId,
    projectId: existing.projectId,
    vendorId: data.vendorId,
    budgetItemId: data.budgetItemId,
    changeOrderId: data.changeOrderId,
  });

  if (!relationCheck.ok) {
    return {
      error: relationCheck.error,
      message: relationCheck.message,
    };
  }

  const updateFields = buildWhitelistedPoUpdateData(data);

  try {
    const updated = await runInTransaction(async (tx) => {
      const taxRate =
        data.taxRate !== undefined
          ? toNum(data.taxRate)
          : toNum(existing.taxRate);
      const shippingCost =
        data.shippingCost !== undefined
          ? toNum(data.shippingCost)
          : toNum(existing.shippingCost);

      const effectiveTaxProfileId =
        data.taxProfileId !== undefined
          ? data.taxProfileId
          : ((existing as { taxProfileId?: string | null }).taxProfileId ??
            null);

      const totals = await computeLivePoTotalsTx(
        tx,
        id,
        tenantId,
        taxRate,
        shippingCost,
        effectiveTaxProfileId,
      );

      const updateResult = await tx.purchaseOrder.updateMany({
        where: {
          id,
          tenantId,
          deletedAt: null,
          status: existing.status,
        },
        data: {
          ...updateFields,
          taxRate: totals.taxRate,
          subtotal: totals.subtotal,
          shippingCost: totals.shippingCost,
          taxAmount: totals.taxAmount,
          withholdingAmount: totals.withholdingAmount,
          netPayable: totals.netPayable,
          totalAmount: totals.totalAmount,
        },
      });

      if (updateResult.count === 0) {
        throw new PurchaseOrderTxError(
          "CONFLICT",
          "Purchase order was modified concurrently",
        );
      }

      if (effectiveTaxProfileId !== undefined) {
        await replaceEntityTaxLines(tx as unknown as TaxDbClient, {
          tenantId,
          entityType: "PURCHASE_ORDER",
          entityId: id,
          lines: totals.taxLines,
        });
      }

      const res = await tx.purchaseOrder.findFirst({
        where: { id, tenantId, deletedAt: null },
        include: {
          items: {
            where: { deletedAt: null },
            orderBy: { sortOrder: "asc" },
          },
        },
      });

      if (!res) {
        throw new PurchaseOrderTxError("NOT_FOUND", "Purchase order not found");
      }

      const oldBudgetItemId = existing.budgetItemId;
      const newBudgetItemId = res.budgetItemId;

      if (oldBudgetItemId && oldBudgetItemId !== newBudgetItemId) {
        await recalculateBudgetItemCommittedCost(tx, oldBudgetItemId, tenantId);
      }
      if (newBudgetItemId) {
        await recalculateBudgetItemCommittedCost(tx, newBudgetItemId, tenantId);
      }

      return res;
    });

    return { data: updated };
  } catch (err) {
    return formatPoTxError(err);
  }
};

/**
 * Soft-deletes an eligible purchase order and cascades soft-deletion to its line items.
 */
export const deletePurchaseOrder = async (id: string, tenantId: string) => {
  const existing = await prisma.purchaseOrder.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  if (!isPurchaseOrderDeletable(existing.status)) {
    return {
      error: "INVALID_STATE" as const,
      message: `Purchase order in '${existing.status}' status cannot be deleted`,
    };
  }

  try {
    await runInTransaction(async (tx) => {
      const deletedAt = new Date();
      const res = await tx.purchaseOrder.updateMany({
        where: {
          id,
          tenantId,
          deletedAt: null,
          status: existing.status,
        },
        data: { deletedAt },
      });

      if (res.count === 0) {
        throw new PurchaseOrderTxError(
          "CONFLICT",
          "Purchase order was modified or deleted concurrently",
        );
      }

      await tx.purchaseOrderItem.updateMany({
        where: {
          purchaseOrderId: id,
          tenantId,
          deletedAt: null,
        },
        data: { deletedAt },
      });

      if (existing.budgetItemId) {
        await recalculateBudgetItemCommittedCost(
          tx,
          existing.budgetItemId,
          tenantId,
        );
      }
    });

    return { data: true };
  } catch (err) {
    return formatPoTxError(err);
  }
};

/**
 * Appends a line item to an editable purchase order and recalculates totals atomically.
 */
export const addPurchaseOrderItem = async (
  id: string,
  tenantId: string,
  data: CreatePurchaseOrderItemInput,
) => {
  const existing = await prisma.purchaseOrder.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!existing) {
    return { error: "NOT_FOUND" as const };
  }

  if (!isPurchaseOrderEditable(existing.status)) {
    return {
      error: "INVALID_STATE" as const,
      message: `Cannot add items to a purchase order in '${existing.status}' status`,
    };
  }

  const quantity = Number(data.quantity);
  const unitCost = Number(data.unitCost);
  const totalCost = calculateLineItemTotal(quantity, unitCost);

  try {
    const result = await runInTransaction(async (tx) => {
      const item = await tx.purchaseOrderItem.create({
        data: {
          tenantId,
          purchaseOrderId: id,
          description: String(data.description),
          category: String(data.category),
          quantity,
          unit: String(data.unit),
          unitCost,
          totalCost,
          notes: data.notes ?? null,
          sortOrder: data.sortOrder ?? 0,
        },
      });

      const totals = await computeLivePoTotalsTx(
        tx,
        id,
        tenantId,
        toNum(existing.taxRate),
        toNum(existing.shippingCost),
        (existing as { taxProfileId?: string | null }).taxProfileId ?? null,
      );

      const poUpdate = await tx.purchaseOrder.updateMany({
        where: {
          id,
          tenantId,
          deletedAt: null,
          status: existing.status,
        },
        data: {
          subtotal: totals.subtotal,
          taxAmount: totals.taxAmount,
          withholdingAmount: totals.withholdingAmount,
          netPayable: totals.netPayable,
          totalAmount: totals.totalAmount,
        },
      });

      if (poUpdate.count === 0) {
        throw new PurchaseOrderTxError(
          "CONFLICT",
          "Purchase order was modified concurrently",
        );
      }

      if (existing.budgetItemId) {
        await recalculateBudgetItemCommittedCost(
          tx,
          existing.budgetItemId,
          tenantId,
        );
      }

      return item;
    });

    return { data: result };
  } catch (err) {
    return formatPoTxError(err);
  }
};

/**
 * Updates an active line item on an editable purchase order and recomputes live totals.
 */
export const updatePurchaseOrderItem = async (
  id: string,
  itemId: string,
  tenantId: string,
  data: UpdatePurchaseOrderItemInput,
) => {
  const po = await prisma.purchaseOrder.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!po) {
    return { error: "NOT_FOUND" as const };
  }

  if (!isPurchaseOrderEditable(po.status)) {
    return {
      error: "INVALID_STATE" as const,
      message: `Cannot update items on a purchase order in '${po.status}' status`,
    };
  }

  const existingItem = await prisma.purchaseOrderItem.findFirst({
    where: {
      id: itemId,
      purchaseOrderId: id,
      tenantId,
      deletedAt: null,
    },
  });

  if (!existingItem) {
    return { error: "ITEM_NOT_FOUND" as const };
  }

  const itemUpdateFields = buildWhitelistedPoItemUpdateData(data, existingItem);

  try {
    const result = await runInTransaction(async (tx) => {
      const itemUpdate = await tx.purchaseOrderItem.updateMany({
        where: {
          id: itemId,
          purchaseOrderId: id,
          tenantId,
          deletedAt: null,
        },
        data: itemUpdateFields,
      });

      if (itemUpdate.count === 0) {
        throw new PurchaseOrderTxError(
          "ITEM_NOT_FOUND",
          "Purchase order item not found",
        );
      }

      const item = await tx.purchaseOrderItem.findFirst({
        where: {
          id: itemId,
          purchaseOrderId: id,
          tenantId,
          deletedAt: null,
        },
      });

      if (!item) {
        throw new PurchaseOrderTxError(
          "ITEM_NOT_FOUND",
          "Purchase order item not found",
        );
      }

      const totals = await computeLivePoTotalsTx(
        tx,
        id,
        tenantId,
        toNum(po.taxRate),
        toNum(po.shippingCost),
        (po as { taxProfileId?: string | null }).taxProfileId ?? null,
      );

      const poUpdate = await tx.purchaseOrder.updateMany({
        where: {
          id,
          tenantId,
          deletedAt: null,
          status: po.status,
        },
        data: {
          subtotal: totals.subtotal,
          taxAmount: totals.taxAmount,
          withholdingAmount: totals.withholdingAmount,
          netPayable: totals.netPayable,
          totalAmount: totals.totalAmount,
        },
      });

      if (poUpdate.count === 0) {
        throw new PurchaseOrderTxError(
          "CONFLICT",
          "Purchase order was modified concurrently",
        );
      }

      if (po.budgetItemId) {
        await recalculateBudgetItemCommittedCost(tx, po.budgetItemId, tenantId);
      }

      return item;
    });

    return { data: result };
  } catch (err) {
    return formatPoTxError(err);
  }
};

/**
 * Soft-deletes a line item on an editable purchase order and recalculates PO totals.
 */
export const deletePurchaseOrderItem = async (
  id: string,
  itemId: string,
  tenantId: string,
) => {
  const po = await prisma.purchaseOrder.findFirst({
    where: { id, tenantId, deletedAt: null },
  });

  if (!po) {
    return { error: "NOT_FOUND" as const };
  }

  if (!isPurchaseOrderEditable(po.status)) {
    return {
      error: "INVALID_STATE" as const,
      message: `Cannot delete items from a purchase order in '${po.status}' status`,
    };
  }

  const existingItem = await prisma.purchaseOrderItem.findFirst({
    where: {
      id: itemId,
      purchaseOrderId: id,
      tenantId,
      deletedAt: null,
    },
  });

  if (!existingItem) {
    return { error: "ITEM_NOT_FOUND" as const };
  }

  try {
    await runInTransaction(async (tx) => {
      const deleted = await tx.purchaseOrderItem.updateMany({
        where: {
          id: itemId,
          purchaseOrderId: id,
          tenantId,
          deletedAt: null,
        },
        data: { deletedAt: new Date() },
      });

      if (deleted.count === 0) {
        throw new PurchaseOrderTxError(
          "ITEM_NOT_FOUND",
          "Purchase order item not found",
        );
      }

      const totals = await computeLivePoTotalsTx(
        tx,
        id,
        tenantId,
        toNum(po.taxRate),
        toNum(po.shippingCost),
        (po as { taxProfileId?: string | null }).taxProfileId ?? null,
      );

      const poUpdate = await tx.purchaseOrder.updateMany({
        where: {
          id,
          tenantId,
          deletedAt: null,
          status: po.status,
        },
        data: {
          subtotal: totals.subtotal,
          taxAmount: totals.taxAmount,
          withholdingAmount: totals.withholdingAmount,
          netPayable: totals.netPayable,
          totalAmount: totals.totalAmount,
        },
      });

      if (poUpdate.count === 0) {
        throw new PurchaseOrderTxError(
          "CONFLICT",
          "Purchase order was modified concurrently",
        );
      }

      if (po.budgetItemId) {
        await recalculateBudgetItemCommittedCost(tx, po.budgetItemId, tenantId);
      }
    });

    return { data: true };
  } catch (err) {
    return formatPoTxError(err);
  }
};

/**
 * Transitions purchase order status via the PO state machine and triggers approval side effects atomically.
 */
export const changePurchaseOrderStatus = async (
  id: string,
  tenantId: string,
  userId: string,
  data: { status: string; notes?: string },
  approverRole?: string,
) => {
  const { status, notes } = data;

  const po = await prisma.purchaseOrder.findUnique({
    where: { id, tenantId },
  });

  if (!po || po.deletedAt) {
    return { error: "NOT_FOUND" as const };
  }

  if (po.status === status) {
    return {
      error: "INVALID_STATE" as const,
      message: `Purchase order is already in '${status}' status`,
    };
  }

  const transitionCheck = validatePurchaseOrderTransition(po.status, status);
  if (!transitionCheck.valid) {
    return {
      error: "INVALID_STATE" as const,
      message:
        transitionCheck.error ??
        `Invalid purchase order transition from '${po.status}' to '${status}'`,
    };
  }

  const updateData: Record<string, unknown> = { status };

  if (status === "approved") {
    updateData.approvedById = userId;
    updateData.approvedAt = new Date();
  } else if (status === "sent" && !po.orderDate) {
    updateData.orderDate = new Date();
  }

  const jobsToEnqueue: Array<{
    tenantId: string;
    projectId: string;
    waiverId: string;
    type: "CONDITIONAL";
    amount: number;
  }> = [];

  try {
    const updated = await runInTransaction(async (tx) => {
      if (status === "approved") {
        const evaluatedAmount =
          toNum(po.baseAmount) > 0 ? po.baseAmount : po.totalAmount;
        const matrixResult = await evaluateOrAdvanceApprovalMatrix(
          tx as unknown as ApprovalMatrixDbClient,
          {
            tenantId,
            entityType: "PURCHASE_ORDER",
            entityId: id,
            projectId: po.projectId,
            amount: evaluatedAmount,
            currency: po.currency,
            requestedBy: po.requestedBy,
            approverId: userId,
            approverRole,
            comments: notes,
          },
        );

        if (matrixResult.status === "SOD_VIOLATION") {
          throw new PurchaseOrderTxError("SOD_VIOLATION", matrixResult.message);
        }
        if (matrixResult.status === "ROLE_REQUIRED") {
          throw new PurchaseOrderTxError(
            "APPROVAL_ROLE_REQUIRED",
            matrixResult.message,
          );
        }
        if (matrixResult.status === "PENDING_NEXT_STEP") {
          await tx.purchaseOrderStatusHistory.create({
            data: {
              tenantId,
              purchaseOrderId: id,
              fromStatus: po.status,
              toStatus: po.status,
              changedBy: userId,
              notes: notes
                ? `${notes} (${matrixResult.message})`
                : matrixResult.message,
            },
          });
          return {
            ...po,
            approvalStatus: "PENDING_NEXT_STEP" as const,
            approvalRequest: matrixResult.approvalRequest,
          };
        }
      }

      const updateResult = await tx.purchaseOrder.updateMany({
        where: {
          id,
          tenantId,
          deletedAt: null,
          status: po.status,
        },
        data: updateData,
      });

      if (updateResult.count === 0) {
        throw new PurchaseOrderTxError(
          "CONFLICT",
          "Purchase order status was modified concurrently",
        );
      }

      const result = await tx.purchaseOrder.findFirst({
        where: { id, tenantId, deletedAt: null },
      });

      if (!result) {
        throw new PurchaseOrderTxError("NOT_FOUND", "Purchase order not found");
      }

      await tx.purchaseOrderStatusHistory.create({
        data: {
          tenantId,
          purchaseOrderId: id,
          fromStatus: po.status,
          toStatus: status,
          changedBy: userId,
          notes,
        },
      });

      if (status === "submitted") {
        await ensureApprovalRequest(tx as unknown as ApprovalMatrixDbClient, {
          tenantId,
          entityType: "PURCHASE_ORDER",
          entityId: id,
          projectId: po.projectId,
          amount: toNum(po.baseAmount) > 0 ? po.baseAmount : po.totalAmount,
          currency: po.currency,
          requestedBy: po.requestedBy,
        });
      } else if (status === "rejected" || status === "void") {
        await closePendingApprovalRequest(
          tx as unknown as ApprovalMatrixDbClient,
          {
            tenantId,
            entityType: "PURCHASE_ORDER",
            entityId: id,
            outcome: status === "rejected" ? "REJECTED" : "CANCELLED",
            actorId: userId,
            comments: notes,
          },
        );
      }

      if (status === "approved") {
        const grossAmount = toMoneyNumber(
          result.totalAmount ?? po.totalAmount,
          2,
        );

        await ledgerService.recordEntry(
          {
            tenantId,
            projectId: po.projectId,
            amount: grossAmount,
            currency: result.currency || po.currency,
            entryType: "DEBIT",
            sourceCategory: "PURCHASE_ORDER",
            sourceId: po.id,
            description: `Purchase Order ${po.poNumber} approved`,
            recordedBy: userId,
          },
          tx,
        );

        const retainageRate = DEFAULT_PO_RETAINAGE_PERCENT;
        const retained = percentOfMoney(grossAmount, retainageRate, 2).toNumber(
          2,
        );

        if (retained > 0) {
          await tx.retainageRecord.create({
            data: {
              tenantId,
              projectId: po.projectId,
              vendorId: po.vendorId || undefined,
              retainagePercent: retainageRate,
              grossAmount,
              retainedAmount: retained,
              balanceHeld: retained,
              releasedAmount: 0,
              periodFrom: po.orderDate || new Date(),
              periodTo: po.expectedDelivery || new Date(),
              status: "held",
              createdBy: userId,
              notes: `Auto-created from PO ${po.poNumber} approval`,
            },
          });
        }

        const waiver = await tx.lienWaiver.create({
          data: {
            tenantId,
            projectId: po.projectId,
            vendorId: po.vendorId,
            type: "CONDITIONAL",
            amount: grossAmount,
            status: "DRAFT",
          },
        });

        jobsToEnqueue.push({
          tenantId,
          projectId: po.projectId,
          waiverId: waiver.id,
          type: "CONDITIONAL",
          amount: grossAmount,
        });
      }

      if (result.budgetItemId) {
        await recalculateBudgetItemCommittedCost(
          tx,
          result.budgetItemId,
          tenantId,
        );
      }

      return result;
    });

    if (jobsToEnqueue.length > 0) {
      await Promise.all(
        jobsToEnqueue.map((job) =>
          reportsQueue.add("generate-lien-waiver", job),
        ),
      );
    }

    return { data: updated };
  } catch (err) {
    return formatPoTxError(err);
  }
};

/**
 * Records received quantities against PO line items, enforcing ordered bounds and atomic status progression.
 */
export const receivePurchaseOrderItems = async (
  id: string,
  tenantId: string,
  userId: string,
  items: Array<{ itemId: string; quantityReceived: number; notes?: string }>,
) => {
  if (!items || items.length === 0) {
    return {
      error: "BAD_REQUEST" as const,
      message: "At least one item is required for receiving",
    };
  }

  const po = await prisma.purchaseOrder.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: { items: { where: { deletedAt: null } } },
  });

  if (!po) {
    return { error: "NOT_FOUND" as const };
  }

  if (!isPurchaseOrderReceivable(po.status)) {
    return {
      error: "INVALID_STATE" as const,
      message: `Purchase order in '${po.status}' status cannot receive items`,
    };
  }

  const poItemsById = new Map(po.items.map((item) => [item.id, item]));
  const mergedUpdates = new Map<
    string,
    { quantityReceived: number; notes: string[] }
  >();

  for (const itemUpdate of items) {
    if (
      !Number.isFinite(itemUpdate.quantityReceived) ||
      itemUpdate.quantityReceived < 0
    ) {
      return {
        error: "BAD_REQUEST" as const,
        message: "Received quantity must be a finite non-negative number",
      };
    }

    if (!poItemsById.has(itemUpdate.itemId)) {
      return {
        error: "ITEM_NOT_FOUND" as const,
        message: `Purchase order item '${itemUpdate.itemId}' does not belong to this purchase order`,
      };
    }

    const existingMerge = mergedUpdates.get(itemUpdate.itemId);
    if (existingMerge) {
      existingMerge.quantityReceived += itemUpdate.quantityReceived;
      if (itemUpdate.notes?.trim()) {
        existingMerge.notes.push(itemUpdate.notes.trim());
      }
    } else {
      mergedUpdates.set(itemUpdate.itemId, {
        quantityReceived: itemUpdate.quantityReceived,
        notes: itemUpdate.notes?.trim() ? [itemUpdate.notes.trim()] : [],
      });
    }
  }

  const projectedQuantities = new Map<string, number>();
  for (const [itemId, merged] of mergedUpdates.entries()) {
    const poItem = poItemsById.get(itemId)!;
    const currentReceived = toNum(poItem.quantityReceived);
    const nextReceived = currentReceived + merged.quantityReceived;
    const orderedQuantity = toNum(poItem.quantity);

    if (nextReceived > orderedQuantity + QUANTITY_EPSILON) {
      return {
        error: "BAD_REQUEST" as const,
        message: `Cannot receive more than ordered quantity for item '${poItem.description}' (ordered: ${orderedQuantity}, attempted total: ${nextReceived})`,
      };
    }

    projectedQuantities.set(itemId, nextReceived);
  }

  try {
    const result = await runInTransaction(async (tx) => {
      const now = new Date();
      const datePrefix = now.toISOString().split("T")[0];

      for (const [itemId, merged] of mergedUpdates.entries()) {
        const poItem = poItemsById.get(itemId)!;
        const nextReceived = projectedQuantities.get(itemId)!;
        const combinedNotes =
          merged.notes.length > 0
            ? `${poItem.notes ? `${poItem.notes}\n` : ""}${merged.notes
                .map((note) => `${datePrefix}: ${note}`)
                .join("\n")}`
            : undefined;

        const itemUpdateRes = await tx.purchaseOrderItem.updateMany({
          where: {
            id: itemId,
            purchaseOrderId: id,
            tenantId,
            deletedAt: null,
          },
          data: {
            quantityReceived: nextReceived,
            receivedAt: now,
            ...(combinedNotes !== undefined ? { notes: combinedNotes } : {}),
          },
        });

        if (itemUpdateRes.count === 0) {
          throw new PurchaseOrderTxError(
            "ITEM_NOT_FOUND",
            "Purchase order item no longer exists",
          );
        }
      }

      let allReceived = po.items.length > 0;
      let anyReceived = false;

      for (const item of po.items) {
        const qtyReceived =
          projectedQuantities.get(item.id) ?? toNum(item.quantityReceived);
        const orderedQty = toNum(item.quantity);

        if (qtyReceived + QUANTITY_EPSILON < orderedQty) {
          allReceived = false;
        }
        if (qtyReceived > 0) {
          anyReceived = true;
        }
      }

      let newStatus = po.status;
      if (allReceived) {
        newStatus = "received";
      } else if (anyReceived) {
        newStatus = "partially_received";
      }

      const poUpdate = await tx.purchaseOrder.updateMany({
        where: {
          id,
          tenantId,
          deletedAt: null,
          status: po.status,
        },
        data:
          newStatus !== po.status
            ? {
                status: newStatus,
                actualDelivery: allReceived ? now : null,
              }
            : { updatedAt: now },
      });

      if (poUpdate.count === 0) {
        throw new PurchaseOrderTxError(
          "CONFLICT",
          "Purchase order status was modified concurrently",
        );
      }

      if (newStatus !== po.status) {
        await tx.purchaseOrderStatusHistory.create({
          data: {
            tenantId,
            purchaseOrderId: id,
            fromStatus: po.status,
            toStatus: newStatus,
            changedBy: userId,
            notes: "Status updated automatically upon receiving items",
          },
        });

        if (po.budgetItemId) {
          await recalculateBudgetItemCommittedCost(
            tx,
            po.budgetItemId,
            tenantId,
          );
        }
      }

      return tx.purchaseOrder.findFirst({
        where: { id, tenantId, deletedAt: null },
        include: {
          items: {
            where: { deletedAt: null },
            orderBy: { sortOrder: "asc" },
          },
          statusHistory: {
            orderBy: { createdAt: "desc" },
            where: { deletedAt: null },
          },
        },
      });
    });

    return { data: result };
  } catch (err) {
    return formatPoTxError(err);
  }
};
