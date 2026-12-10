import {
  MoneyDecimal,
  percentOfMoney,
  sumMoney,
  type PurchaseOrderStatus,
} from "@pillar/shared";

/**
 * POs may only be edited directly before approval locks financial commitments and ledger entries.
 */
export const PURCHASE_ORDER_EDITABLE_STATUSES = [
  "draft",
  "submitted",
  "rejected",
] as const;

/**
 * POs may only be soft-deleted before approval or external dispatch.
 */
export const PURCHASE_ORDER_DELETABLE_STATUSES = ["draft", "rejected"] as const;

export const PURCHASE_ORDER_RECEIVABLE_STATUSES = [
  "sent",
  "partially_received",
] as const;

export const PURCHASE_ORDER_INVOICEABLE_STATUSES = [
  "sent",
  "partially_received",
  "received",
] as const;

export const PURCHASE_ORDER_TRANSITIONS: Record<
  PurchaseOrderStatus,
  readonly PurchaseOrderStatus[]
> = {
  draft: ["submitted", "void"],
  submitted: ["approved", "rejected", "draft", "void"],
  rejected: ["draft", "submitted", "void"],
  approved: ["sent", "void"],
  sent: ["partially_received", "received", "closed", "void"],
  partially_received: ["received", "closed", "void"],
  received: ["closed"],
  closed: [],
  void: [],
} as const;

export interface PurchaseOrderTransitionValidationResult {
  valid: boolean;
  error?: string;
}

export interface PurchaseOrderTotalsInput {
  items: ReadonlyArray<{ quantity: number; unitCost: number }>;
  taxRate?: number;
  shippingCost?: number;
}

export interface PurchaseOrderTotals {
  subtotal: number;
  taxAmount: number;
  shippingCost: number;
  totalAmount: number;
}

const hasStatus = <T extends readonly PurchaseOrderStatus[]>(
  allowed: T,
  status: string,
): status is T[number] => allowed.includes(status as T[number]);

/**
 * Checks whether a transition between two purchase order statuses is allowed.
 */
export const isValidPurchaseOrderTransition = (
  currentStatus: string,
  nextStatus: string,
): boolean => {
  if (currentStatus === nextStatus) {
    return true;
  }

  const allowed =
    PURCHASE_ORDER_TRANSITIONS[currentStatus as PurchaseOrderStatus];

  if (!allowed) {
    return false;
  }

  return allowed.includes(nextStatus as PurchaseOrderStatus);
};

/**
 * Validates a purchase order status transition and returns an actionable error when invalid.
 */
export const validatePurchaseOrderTransition = (
  currentStatus: string,
  nextStatus: string,
): PurchaseOrderTransitionValidationResult => {
  if (currentStatus === nextStatus) {
    return { valid: true };
  }

  const allowed =
    PURCHASE_ORDER_TRANSITIONS[currentStatus as PurchaseOrderStatus];

  if (!allowed) {
    return {
      valid: false,
      error: `Unknown current purchase order status '${currentStatus}'.`,
    };
  }

  if (!allowed.includes(nextStatus as PurchaseOrderStatus)) {
    const allowedText =
      allowed.length > 0
        ? allowed.map((status) => `'${status}'`).join(", ")
        : "none (terminal state)";

    return {
      valid: false,
      error: `Cannot transition purchase order from '${currentStatus}' to '${nextStatus}'. Allowed transitions from '${currentStatus}' are: ${allowedText}.`,
    };
  }

  return { valid: true };
};

/**
 * Returns true if the purchase order status allows modifying PO fields or line items.
 */
export const isPurchaseOrderEditable = (status: string): boolean =>
  hasStatus(PURCHASE_ORDER_EDITABLE_STATUSES, status);

/**
 * Returns true if the purchase order status allows soft deletion.
 */
export const isPurchaseOrderDeletable = (status: string): boolean =>
  hasStatus(PURCHASE_ORDER_DELETABLE_STATUSES, status);

/**
 * Returns true if goods receipt can be recorded against the purchase order.
 */
export const isPurchaseOrderReceivable = (status: string): boolean =>
  hasStatus(PURCHASE_ORDER_RECEIVABLE_STATUSES, status);

/**
 * Returns true if vendor invoices can be created against the purchase order.
 */
export const isPurchaseOrderInvoiceable = (status: string): boolean =>
  hasStatus(PURCHASE_ORDER_INVOICEABLE_STATUSES, status);

/**
 * Calculates the currency-rounded line item total.
 */
export const calculateLineItemTotal = (
  quantity: number,
  unitCost: number,
): number => {
  if (!Number.isFinite(quantity) || !Number.isFinite(unitCost)) {
    return 0;
  }
  return MoneyDecimal.from(Math.max(0, quantity))
    .times(MoneyDecimal.from(Math.max(0, unitCost)))
    .toNumber(2);
};

/**
 * Calculates server-authoritative purchase order subtotal, tax amount, shipping cost, and total using base-10 Decimal math.
 */
export const calculatePurchaseOrderTotals = ({
  items,
  taxRate = 0,
  shippingCost = 0,
}: PurchaseOrderTotalsInput): PurchaseOrderTotals => {
  const subtotalDec = sumMoney(
    items.map((item) => calculateLineItemTotal(item.quantity, item.unitCost)),
    2,
  );
  const safeTaxRate =
    Number.isFinite(taxRate) && taxRate > 0 ? Math.min(taxRate, 1) : 0;
  const safeShippingDec =
    Number.isFinite(shippingCost) && shippingCost > 0
      ? MoneyDecimal.from(shippingCost).round(2)
      : MoneyDecimal.zero();
  // `taxRate` on PurchaseOrder is stored as fraction (e.g. 0.0825 = 8.25%)
  const taxAmountDec = percentOfMoney(
    subtotalDec,
    MoneyDecimal.from(safeTaxRate).times(100),
    2,
  );
  const totalAmountDec = subtotalDec
    .plus(taxAmountDec)
    .plus(safeShippingDec)
    .round(2);

  return {
    subtotal: subtotalDec.toNumber(2),
    taxAmount: taxAmountDec.toNumber(2),
    shippingCost: safeShippingDec.toNumber(2),
    totalAmount: totalAmountDec.toNumber(2),
  };
};

/**
 * Scores vendor price compliance on a 0-100 scale without division-by-zero NaN/Infinity issues.
 */
export const calculatePriceVarianceScore = (
  expectedUnitPrice: number,
  actualUnitPrice: number,
): number => {
  if (
    !Number.isFinite(expectedUnitPrice) ||
    !Number.isFinite(actualUnitPrice)
  ) {
    return 0;
  }
  if (expectedUnitPrice <= 0) {
    return actualUnitPrice <= 0 ? 100 : 0;
  }
  const priceDiff = actualUnitPrice - expectedUnitPrice;
  const variancePct = Math.round((priceDiff / expectedUnitPrice) * 100);
  return Math.min(100, Math.max(0, 100 - variancePct));
};
