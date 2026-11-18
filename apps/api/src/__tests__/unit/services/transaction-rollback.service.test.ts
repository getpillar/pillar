/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as ChangeOrderService from "@/modules/change-orders/services/change-order.service";
import * as ThreeWayMatchService from "@/modules/procurement/services/three-way-match.service";
import * as PaymentApplicationService from "@/modules/finance/services/payment-application.service";
import * as PurchaseOrderService from "@/modules/procurement/services/purchase-order.service";
import * as ExpenseService from "@/modules/budget/services/expense.service";
import { prisma, runInTransaction } from "@pillar/database";
import { reportsQueue } from "@/common/queues";

vi.mock("@pillar/database", () => {
  const mockDecimal = class {
    value: number;
    constructor(val: number) {
      this.value = val;
    }
    toNumber() {
      return Number(this.value);
    }
  };

  const mockPrisma: any = {
    changeOrder: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      aggregate: vi.fn(),
    },
    changeOrderItem: {
      create: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    budgetItem: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
    },
    receivingDiscrepancy: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      count: vi.fn(),
    },
    vendorInvoice: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
    },
    paymentApplication: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
    },
    subcontractor: {
      findFirst: vi.fn(),
    },
    retainageRecord: {
      create: vi.fn(),
    },
    lienWaiver: {
      create: vi.fn(),
    },
    financialLedgerRecord: {
      create: vi.fn(),
    },
    purchaseOrder: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
    },
    purchaseOrderStatusHistory: {
      create: vi.fn(),
    },
    expense: {
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      aggregate: vi.fn(),
    },
    project: {
      findFirst: vi.fn(),
    },
    tenantMembership: {
      findMany: vi.fn(),
    },
  };

  return {
    prisma: mockPrisma,
    runInTransaction: vi.fn(async (cb) => {
      return cb(mockPrisma);
    }),
    Prisma: {
      Decimal: mockDecimal,
      JsonNull: "JsonNull",
    },
  };
});

vi.mock("@/common/queues.js", () => ({
  reportsQueue: {
    add: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock("@/modules/finance/services/ledger.service.js", () => ({
  ledgerService: {
    recordEntry: vi.fn().mockResolvedValue(true),
  },
}));

vi.mock("@/modules/budget/services/budget-recalc.service.js", () => ({
  recalculateBudgetItemActualCost: vi.fn().mockResolvedValue(true),
}));

describe("Financial Transaction Boundaries & Atomicity Tests (Rank 2)", () => {
  const tenantId = "tenant-audit-123";
  const projectId = "project-audit-456";
  const userId = "user-audit-789";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Change Order Line Item Mutations", () => {
    it("addChangeOrderItem should execute inside runInTransaction and rollback if updateMany throws", async () => {
      vi.mocked(prisma.changeOrder.findFirst).mockResolvedValue({
        id: "co-1",
        projectId,
        tenantId,
        status: "draft",
      } as any);

      vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([
        { id: "bi-1" } as any,
      ]);

      vi.mocked(prisma.changeOrderItem.create).mockResolvedValue({
        id: "item-1",
        changeOrderId: "co-1",
        tenantId,
        category: "labor",
        description: "Overtime labor",
        quantity: 10,
        unitCost: 75,
        totalCost: 750,
        budgetItemId: "bi-1",
      } as any);

      vi.mocked(prisma.changeOrderItem.findMany).mockResolvedValue([
        { totalCost: 750 } as any,
      ]);

      // Simulate a failure during parent change order update
      vi.mocked(prisma.changeOrder.updateMany).mockRejectedValueOnce(
        new Error("Database write error during CO total recalculation"),
      );

      await expect(
        ChangeOrderService.addChangeOrderItem("co-1", tenantId, {
          category: "labor",
          description: "Overtime labor",
          unitCost: 75,
          quantity: 10,
          budgetItemId: "bi-1",
        }),
      ).rejects.toThrow("Database write error during CO total recalculation");

      expect(runInTransaction).toHaveBeenCalled();
    });

    it("removeChangeOrderItem should execute inside runInTransaction and propagate rollback error", async () => {
      vi.mocked(prisma.changeOrder.findFirst).mockResolvedValue({
        id: "co-1",
        projectId,
        tenantId,
        status: "draft",
      } as any);

      vi.mocked(prisma.changeOrderItem.updateMany).mockResolvedValue({
        count: 1,
      } as any);

      vi.mocked(prisma.changeOrderItem.findMany).mockResolvedValue([]);

      // Simulate error when updating parent total
      vi.mocked(prisma.changeOrder.updateMany).mockRejectedValueOnce(
        new Error("Connection terminated"),
      );

      await expect(
        ChangeOrderService.removeChangeOrderItem("co-1", "item-1", tenantId),
      ).rejects.toThrow("Connection terminated");

      expect(runInTransaction).toHaveBeenCalled();
    });
  });

  describe("Three-Way Match Discrepancy Resolution", () => {
    it("resolveDiscrepancy should execute inside runInTransaction and rollback if invoice update fails", async () => {
      vi.mocked(prisma.receivingDiscrepancy.findFirst)
        .mockResolvedValueOnce({
          id: "disc-1",
          tenantId,
          vendorInvoiceId: "inv-1",
        } as any)
        .mockResolvedValueOnce({
          id: "disc-1",
          tenantId,
          vendorInvoiceId: "inv-1",
          status: "RESOLVED",
        } as any);

      vi.mocked(prisma.receivingDiscrepancy.updateMany).mockResolvedValue({
        count: 1,
      } as any);

      vi.mocked(prisma.receivingDiscrepancy.count).mockResolvedValue(0);

      // Simulate error when updating vendor invoice status
      vi.mocked(prisma.vendorInvoice.updateMany).mockRejectedValueOnce(
        new Error("Deadlock detected during invoice status update"),
      );

      await expect(
        ThreeWayMatchService.resolveDiscrepancy("disc-1", tenantId, userId, {
          status: "RESOLVED",
          notes: "Waived by PM",
        }),
      ).rejects.toThrow("Deadlock detected during invoice status update");

      expect(runInTransaction).toHaveBeenCalled();
    });

    it("resolveDiscrepancy should rollback transaction if ledgerService.recordEntry fails when auto-approving with variance", async () => {
      vi.mocked(prisma.receivingDiscrepancy.findFirst)
        .mockResolvedValueOnce({
          id: "disc-1",
          tenantId,
          vendorInvoiceId: "inv-1",
          status: "OPEN",
        } as any)
        .mockResolvedValueOnce({
          id: "disc-1",
          tenantId,
          vendorInvoiceId: "inv-1",
          status: "RESOLVED",
        } as any);

      vi.mocked(prisma.receivingDiscrepancy.updateMany).mockResolvedValue({
        count: 1,
      } as any);
      vi.mocked(prisma.receivingDiscrepancy.count).mockResolvedValue(0);
      vi.mocked(prisma.vendorInvoice.updateMany).mockResolvedValue({
        count: 1,
      } as any);
      vi.mocked(prisma.vendorInvoice.findFirst).mockResolvedValueOnce({
        id: "inv-1",
        tenantId,
        projectId,
        purchaseOrderId: "po-1",
        invoiceNumber: "INV-1001",
        totalAmount: 1000,
        purchaseOrder: { id: "po-1", poNumber: "PO-001" },
      } as any);

      const { ledgerService } =
        await import("@/modules/finance/services/ledger.service.js");
      vi.mocked(ledgerService.recordEntry).mockRejectedValueOnce(
        new Error("Ledger write failure during variance approval"),
      );

      await expect(
        ThreeWayMatchService.resolveDiscrepancy("disc-1", tenantId, userId, {
          status: "RESOLVED",
          notes: "Approved with variance",
        }),
      ).rejects.toThrow("Ledger write failure during variance approval");

      expect(runInTransaction).toHaveBeenCalled();
      expect(ledgerService.recordEntry).toHaveBeenCalledTimes(1);
    });
  });

  describe("Payment Application Post-Commit Queue Enqueueing", () => {
    it("should NOT enqueue reportsQueue jobs if transaction fails midway", async () => {
      const mockDecimal = (val: number) => ({ toNumber: () => val });

      vi.mocked(prisma.paymentApplication.findUnique).mockResolvedValue({
        id: "app-1",
        tenantId,
        projectId,
        status: "submitted",
        deletedAt: null,
      } as any);

      vi.mocked(prisma.paymentApplication.findFirst).mockResolvedValue({
        id: "app-1",
        tenantId,
        projectId,
        applicationNumber: 1,
        status: "approved",
        periodStart: new Date(),
        periodEnd: new Date(),
        totalRetainage: mockDecimal(500),
        retainagePercentage: mockDecimal(10),
        totalCompletedAndStored: mockDecimal(5000),
        currentPaymentDue: mockDecimal(4500),
        lineItems: [],
      } as any);

      vi.mocked(prisma.paymentApplication.updateMany).mockResolvedValue({
        count: 1,
      } as any);

      vi.mocked(prisma.retainageRecord.create).mockResolvedValue({
        id: "ret-1",
      } as any);

      vi.mocked(prisma.lienWaiver.create).mockResolvedValue({
        id: "waiver-1",
      } as any);

      // Simulate failure on ledger record entry inside the transaction
      const { ledgerService } =
        await import("@/modules/finance/services/ledger.service.js");
      vi.mocked(ledgerService.recordEntry).mockRejectedValueOnce(
        new Error("Ledger balance validation failed"),
      );

      await expect(
        PaymentApplicationService.updatePaymentApplicationStatus(
          "app-1",
          tenantId,
          "approved",
          userId,
        ),
      ).rejects.toThrow("Ledger balance validation failed");

      // Verify no phantom jobs were pushed to reportsQueue
      expect(reportsQueue.add).not.toHaveBeenCalled();
    });
  });

  describe("Purchase Order Approval Post-Commit Queue Enqueueing", () => {
    it("should rollback and NOT enqueue reportsQueue jobs if PO approval transaction fails", async () => {
      vi.mocked(prisma.purchaseOrder.findUnique).mockResolvedValue({
        id: "po-1",
        tenantId,
        projectId,
        poNumber: "PO-001",
        status: "submitted",
        totalAmount: 2500,
        retainagePercent: 10,
      } as any);

      vi.mocked(prisma.purchaseOrder.findFirst).mockResolvedValue({
        id: "po-1",
        tenantId,
        projectId,
        poNumber: "PO-001",
        status: "approved",
        totalAmount: 2500,
      } as any);

      vi.mocked(prisma.purchaseOrder.updateMany).mockResolvedValue({
        count: 1,
      } as any);

      vi.mocked(prisma.purchaseOrderStatusHistory.create).mockResolvedValue({
        id: "history-1",
      } as any);

      // Simulate failure during ledger recording in transaction
      const { ledgerService } =
        await import("@/modules/finance/services/ledger.service.js");
      vi.mocked(ledgerService.recordEntry).mockRejectedValueOnce(
        new Error("Ledger account locked"),
      );

      await expect(
        PurchaseOrderService.changePurchaseOrderStatus(
          "po-1",
          tenantId,
          userId,
          {
            status: "approved",
          },
        ),
      ).rejects.toThrow("Ledger account locked");

      expect(reportsQueue.add).not.toHaveBeenCalled();
    });
  });

  describe("Expense Operations Inside Transaction", () => {
    it("updateExpense should rollback if budget recalculation fails", async () => {
      vi.mocked(prisma.expense.findFirst).mockResolvedValue({
        id: "exp-1",
        tenantId,
        projectId,
        budgetItemId: "bi-1",
        amount: 200,
        deletedAt: null,
      } as any);

      vi.mocked(prisma.expense.updateMany).mockResolvedValue({
        count: 1,
      } as any);

      const { recalculateBudgetItemActualCost } =
        await import("@/modules/budget/services/budget-recalc.service.js");
      vi.mocked(recalculateBudgetItemActualCost).mockRejectedValueOnce(
        new Error("Recalculation lock timeout"),
      );

      await expect(
        ExpenseService.updateExpense("exp-1", tenantId, { amount: 350 }),
      ).rejects.toThrow("Recalculation lock timeout");

      expect(runInTransaction).toHaveBeenCalled();
    });
  });
});
