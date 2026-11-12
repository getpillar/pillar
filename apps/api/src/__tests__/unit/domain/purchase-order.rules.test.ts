import { describe, expect, it } from "vitest";
import {
  PURCHASE_ORDER_DELETABLE_STATUSES,
  PURCHASE_ORDER_EDITABLE_STATUSES,
  PURCHASE_ORDER_INVOICEABLE_STATUSES,
  PURCHASE_ORDER_RECEIVABLE_STATUSES,
  PURCHASE_ORDER_TRANSITIONS,
  calculateLineItemTotal,
  calculatePriceVarianceScore,
  calculatePurchaseOrderTotals,
  isPurchaseOrderDeletable,
  isPurchaseOrderEditable,
  isPurchaseOrderInvoiceable,
  isPurchaseOrderReceivable,
  isValidPurchaseOrderTransition,
  validatePurchaseOrderTransition,
} from "@/modules/procurement/domain/purchase-order.rules.js";

describe("Purchase Order Rules", () => {
  describe("PURCHASE_ORDER_TRANSITIONS & status helpers", () => {
    it("defines expected lifecycle transition table and terminal states", () => {
      expect(PURCHASE_ORDER_TRANSITIONS.draft).toEqual(["submitted", "void"]);
      expect(PURCHASE_ORDER_TRANSITIONS.submitted).toEqual([
        "approved",
        "rejected",
        "draft",
        "void",
      ]);
      expect(PURCHASE_ORDER_TRANSITIONS.rejected).toEqual([
        "draft",
        "submitted",
        "void",
      ]);
      expect(PURCHASE_ORDER_TRANSITIONS.approved).toEqual(["sent", "void"]);
      expect(PURCHASE_ORDER_TRANSITIONS.sent).toEqual([
        "partially_received",
        "received",
        "closed",
        "void",
      ]);
      expect(PURCHASE_ORDER_TRANSITIONS.partially_received).toEqual([
        "received",
        "closed",
        "void",
      ]);
      expect(PURCHASE_ORDER_TRANSITIONS.received).toEqual(["closed"]);
      expect(PURCHASE_ORDER_TRANSITIONS.closed).toEqual([]);
      expect(PURCHASE_ORDER_TRANSITIONS.void).toEqual([]);
    });

    it("locks editing and deletion once a PO is approved or dispatched", () => {
      expect(PURCHASE_ORDER_EDITABLE_STATUSES).toEqual([
        "draft",
        "submitted",
        "rejected",
      ]);
      expect(PURCHASE_ORDER_DELETABLE_STATUSES).toEqual(["draft", "rejected"]);
      expect(PURCHASE_ORDER_RECEIVABLE_STATUSES).toEqual([
        "sent",
        "partially_received",
      ]);
      expect(PURCHASE_ORDER_INVOICEABLE_STATUSES).toEqual([
        "sent",
        "partially_received",
        "received",
      ]);

      expect(isPurchaseOrderEditable("draft")).toBe(true);
      expect(isPurchaseOrderEditable("submitted")).toBe(true);
      expect(isPurchaseOrderEditable("rejected")).toBe(true);
      expect(isPurchaseOrderEditable("approved")).toBe(false);
      expect(isPurchaseOrderEditable("sent")).toBe(false);

      expect(isPurchaseOrderDeletable("draft")).toBe(true);
      expect(isPurchaseOrderDeletable("rejected")).toBe(true);
      expect(isPurchaseOrderDeletable("submitted")).toBe(false);
      expect(isPurchaseOrderDeletable("approved")).toBe(false);

      expect(isPurchaseOrderReceivable("sent")).toBe(true);
      expect(isPurchaseOrderReceivable("partially_received")).toBe(true);
      expect(isPurchaseOrderReceivable("approved")).toBe(false);
      expect(isPurchaseOrderReceivable("received")).toBe(false);

      expect(isPurchaseOrderInvoiceable("sent")).toBe(true);
      expect(isPurchaseOrderInvoiceable("partially_received")).toBe(true);
      expect(isPurchaseOrderInvoiceable("received")).toBe(true);
      expect(isPurchaseOrderInvoiceable("draft")).toBe(false);
      expect(isPurchaseOrderInvoiceable("closed")).toBe(false);
    });
  });

  describe("isValidPurchaseOrderTransition & validatePurchaseOrderTransition", () => {
    it("allows idempotent transitions and valid multi-step lifecycle transitions", () => {
      expect(isValidPurchaseOrderTransition("draft", "draft")).toBe(true);
      expect(isValidPurchaseOrderTransition("closed", "closed")).toBe(true);
      expect(isValidPurchaseOrderTransition("draft", "submitted")).toBe(true);
      expect(isValidPurchaseOrderTransition("submitted", "approved")).toBe(
        true,
      );
      expect(isValidPurchaseOrderTransition("approved", "sent")).toBe(true);
      expect(isValidPurchaseOrderTransition("sent", "partially_received")).toBe(
        true,
      );
      expect(
        isValidPurchaseOrderTransition("partially_received", "received"),
      ).toBe(true);
      expect(isValidPurchaseOrderTransition("received", "closed")).toBe(true);
      expect(validatePurchaseOrderTransition("rejected", "draft")).toEqual({
        valid: true,
      });
    });

    it("rejects invalid transitions and unknown statuses with descriptive errors", () => {
      expect(isValidPurchaseOrderTransition("draft", "approved")).toBe(false);
      expect(isValidPurchaseOrderTransition("approved", "draft")).toBe(false);
      expect(isValidPurchaseOrderTransition("void", "draft")).toBe(false);

      const skipped = validatePurchaseOrderTransition("draft", "received");
      expect(skipped.valid).toBe(false);
      expect(skipped.error).toContain("Cannot transition purchase order");
      expect(skipped.error).toContain("'submitted', 'void'");

      const terminal = validatePurchaseOrderTransition("closed", "draft");
      expect(terminal.valid).toBe(false);
      expect(terminal.error).toContain("none (terminal state)");

      const unknown = validatePurchaseOrderTransition("bogus", "draft");
      expect(unknown.valid).toBe(false);
      expect(unknown.error).toContain("Unknown current purchase order status");
    });
  });

  describe("Financial & Price Variance Calculations", () => {
    it("computes rounded line item totals and guards invalid numbers", () => {
      expect(calculateLineItemTotal(3, 0.1)).toBe(0.3);
      expect(calculateLineItemTotal(2.5, 19.995)).toBe(49.99);
      expect(calculateLineItemTotal(-5, 10)).toBe(0);
      expect(calculateLineItemTotal(Number.NaN, 10)).toBe(0);
      expect(calculateLineItemTotal(5, Number.POSITIVE_INFINITY)).toBe(0);
    });

    it("computes authoritative PO subtotal, tax, shipping, and total", () => {
      const totals = calculatePurchaseOrderTotals({
        items: [
          { quantity: 10, unitCost: 25.5 },
          { quantity: 3, unitCost: 33.33 },
        ],
        taxRate: 0.0825,
        shippingCost: 45,
      });

      expect(totals).toEqual({
        subtotal: 354.99,
        taxAmount: 29.29,
        shippingCost: 45,
        totalAmount: 429.28,
      });
    });

    it("clamps negative/excess tax rates and empty items cleanly", () => {
      expect(
        calculatePurchaseOrderTotals({
          items: [],
          taxRate: -0.5,
          shippingCost: -10,
        }),
      ).toEqual({
        subtotal: 0,
        taxAmount: 0,
        shippingCost: 0,
        totalAmount: 0,
      });
    });

    it("scores price compliance without division-by-zero NaN or Infinity", () => {
      expect(calculatePriceVarianceScore(100, 100)).toBe(100);
      expect(calculatePriceVarianceScore(100, 115)).toBe(85);
      expect(calculatePriceVarianceScore(100, 250)).toBe(0);
      expect(calculatePriceVarianceScore(100, 80)).toBe(100);
      expect(calculatePriceVarianceScore(0, 0)).toBe(100);
      expect(calculatePriceVarianceScore(0, 50)).toBe(0);
      expect(calculatePriceVarianceScore(-10, 50)).toBe(0);
      expect(calculatePriceVarianceScore(Number.NaN, 10)).toBe(0);
    });
  });
});
