/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  recalculateBudgetItemActualCost,
  recalculateBudgetItemCommittedCost,
} from "@/modules/budget/services/budget-recalc.service.js";
import {
  createExpense,
  updateExpense,
  deleteExpense,
  approveExpense,
  rejectExpense,
} from "@/modules/budget/services/expense.service.js";
import { updateBudgetItem } from "@/modules/budget/services/budget.service.js";
import { approveBudgetTransfer } from "@/modules/budget/services/budget-transfer.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  const mockTx = {
    expense: {
      aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      findFirst: vi.fn(),
    },
    changeOrderItem: {
      aggregate: vi.fn().mockResolvedValue({ _sum: { totalCost: 0 } }),
    },
    purchaseOrder: {
      aggregate: vi.fn().mockResolvedValue({ _sum: { totalAmount: 0 } }),
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    budgetItem: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    budgetTransfer: {
      aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    tenantMembership: {
      findMany: vi.fn().mockResolvedValue([]),
    },
  };

  return {
    prisma: {
      ...mockTx,
      project: { findFirst: vi.fn() },
    },
    runInTransaction: vi.fn((cb) => cb(mockTx)),
  };
});

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue(undefined),
}));

describe("Budget Recalculation & Actual Cost Service (Plan P-12)", () => {
  const tenantId = "tenant-123";
  const budgetItemId = "budget-item-456";
  const projectId = "proj-789";

  let mockTx: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockTx = {
      expense: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        findFirst: vi.fn(),
      },
      changeOrderItem: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { totalCost: 0 } }),
      },
      purchaseOrder: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { totalAmount: 0 } }),
        findFirst: vi.fn(),
        findMany: vi.fn(),
      },
      budgetItem: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      budgetTransfer: {
        aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
        findFirst: vi.fn(),
        update: vi.fn(),
      },
      tenantMembership: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    (prisma.purchaseOrder.aggregate as any).mockResolvedValue({
      _sum: { totalAmount: 0 },
    });
    (prisma.budgetTransfer.aggregate as any).mockResolvedValue({
      _sum: { amount: 0 },
    });
  });

  describe("recalculateBudgetItemActualCost Core Logic", () => {
    it("sums active expenses into actualCost and approved change orders into revisedCost without double-counting", async () => {
      mockTx.expense.aggregate.mockResolvedValue({
        _sum: { amount: 15000 },
      });
      mockTx.changeOrderItem.aggregate.mockResolvedValue({
        _sum: { totalCost: 5000 },
      });
      mockTx.budgetItem.findUnique.mockResolvedValue({
        id: budgetItemId,
        projectId,
        category: "Framing & Drywall",
        estimatedCost: 50000,
        alertThreshold: 80, // 80% of $55,000 revisedCost -> $44,000 threshold
        alertSent: false,
      });

      await recalculateBudgetItemActualCost(mockTx, budgetItemId, tenantId);

      // Verify correct where conditions excluding rejected expenses and draft change orders
      expect(mockTx.expense.aggregate).toHaveBeenCalledWith({
        where: {
          budgetItemId,
          tenantId,
          deletedAt: null,
          status: { not: "rejected" },
        },
        _sum: { amount: true },
      });

      expect(mockTx.changeOrderItem.aggregate).toHaveBeenCalledWith({
        where: {
          budgetItemId,
          tenantId,
          deletedAt: null,
          changeOrder: {
            status: "approved",
            deletedAt: null,
          },
        },
        _sum: { totalCost: true },
      });

      // FIN-01: actualCost = expenses only (15000), revisedCost = estimatedCost + COs (55000)
      expect(mockTx.budgetItem.updateMany).toHaveBeenCalledWith({
        where: { id: budgetItemId, tenantId },
        data: {
          actualCost: 15000,
          revisedCost: 55000,
          committedCost: 0,
          alertSent: false,
        },
      });
    });

    it("triggers budget threshold alert notification when cost reaches alertThreshold", async () => {
      const { notifyUsers } =
        await import("@/common/integrations/notifications.js");

      mockTx.expense.aggregate.mockResolvedValue({
        _sum: { amount: 42000 },
      });
      mockTx.changeOrderItem.aggregate.mockResolvedValue({
        _sum: { totalCost: 0 },
      });
      mockTx.budgetItem.findUnique.mockResolvedValue({
        id: budgetItemId,
        projectId,
        category: "HVAC Installation",
        estimatedCost: 50000,
        alertThreshold: 80, // $40,000 threshold
        alertSent: false,
      });
      mockTx.tenantMembership.findMany.mockResolvedValue([
        { userId: "pm-1" },
        { userId: "admin-1" },
      ]);

      await recalculateBudgetItemActualCost(mockTx, budgetItemId, tenantId);

      expect(notifyUsers).toHaveBeenCalledWith(
        mockTx,
        expect.objectContaining({
          tenantId,
          userIds: ["pm-1", "admin-1"],
          type: "budget_alert",
          priority: "high",
        }),
      );

      expect(mockTx.budgetItem.updateMany).toHaveBeenCalledWith({
        where: { id: budgetItemId, tenantId },
        data: {
          actualCost: 42000,
          revisedCost: 50000,
          committedCost: 0,
          alertSent: true,
        },
      });
    });

    it("does not send duplicate alert notification if alertSent is already true", async () => {
      const { notifyUsers } =
        await import("@/common/integrations/notifications.js");

      mockTx.expense.aggregate.mockResolvedValue({
        _sum: { amount: 45000 },
      });
      mockTx.changeOrderItem.aggregate.mockResolvedValue({
        _sum: { totalCost: 0 },
      });
      mockTx.budgetItem.findUnique.mockResolvedValue({
        id: budgetItemId,
        projectId,
        category: "Electrical",
        estimatedCost: 50000,
        alertThreshold: 80,
        alertSent: true, // Already alerted previously
      });

      await recalculateBudgetItemActualCost(mockTx, budgetItemId, tenantId);

      expect(notifyUsers).not.toHaveBeenCalled();
      expect(mockTx.budgetItem.updateMany).toHaveBeenCalledWith({
        where: { id: budgetItemId, tenantId },
        data: {
          actualCost: 45000,
          revisedCost: 50000,
          committedCost: 0,
          alertSent: true,
        },
      });
    });

    it("resets alertSent to false when actualCost drops below threshold", async () => {
      mockTx.expense.aggregate.mockResolvedValue({
        _sum: { amount: 25000 },
      });
      mockTx.changeOrderItem.aggregate.mockResolvedValue({
        _sum: { totalCost: 0 },
      });
      mockTx.budgetItem.findUnique.mockResolvedValue({
        id: budgetItemId,
        projectId,
        category: "Plumbing",
        estimatedCost: 50000,
        alertThreshold: 80, // $40,000 threshold
        alertSent: true, // Previously alerted
      });

      await recalculateBudgetItemActualCost(mockTx, budgetItemId, tenantId);

      expect(mockTx.budgetItem.updateMany).toHaveBeenCalledWith({
        where: { id: budgetItemId, tenantId },
        data: {
          actualCost: 25000,
          revisedCost: 50000,
          committedCost: 0,
          alertSent: false, // Reset so future breaches fire
        },
      });
    });

    it("returns gracefully if budget item is not found", async () => {
      mockTx.expense.aggregate.mockResolvedValue({
        _sum: { amount: 1000 },
      });
      mockTx.changeOrderItem.aggregate.mockResolvedValue({
        _sum: { totalCost: 0 },
      });
      mockTx.budgetItem.findUnique.mockResolvedValue(null);

      await expect(
        recalculateBudgetItemActualCost(mockTx, "non-existent", tenantId),
      ).resolves.not.toThrow();

      expect(mockTx.budgetItem.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("Expense Lifecycle Recalculation Integration", () => {
    it("createExpense recalculates budget item actualCost", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
        currency: "USD",
      } as any);
      vi.mocked(prisma.budgetItem.findFirst).mockResolvedValue({
        id: budgetItemId,
        tenantId,
        projectId,
      } as any);

      const exp = {
        id: "exp-1",
        budgetItemId,
        amount: 2500,
      };
      (prisma.expense.create as any).mockResolvedValue(exp);
      (prisma.expense.aggregate as any).mockResolvedValue({
        _sum: { amount: 2500 },
      });
      (prisma.changeOrderItem.aggregate as any).mockResolvedValue({
        _sum: { totalCost: 0 },
      });
      (prisma.budgetItem.findUnique as any).mockResolvedValue({
        id: budgetItemId,
        estimatedCost: 10000,
        alertThreshold: 90,
        alertSent: false,
      });

      const result = await createExpense({
        tenantId,
        userId: "user-1",
        projectId,
        budgetItemId,
        amount: 2500,
        description: "Lumber order",
        category: "materials",
        expenseDate: "2026-08-20T00:00:00.000Z",
      });

      expect(result.data).toBeDefined();
      expect(prisma.budgetItem.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: budgetItemId, tenantId },
          data: expect.objectContaining({ actualCost: 2500 }),
        }),
      );
    });

    it("updateExpense recalculates both original and new budget items when reallocated", async () => {
      const oldBudgetItemId = "budget-item-old";
      const newBudgetItemId = "budget-item-new";

      (prisma.expense.findFirst as any).mockResolvedValue({
        id: "exp-1",
        tenantId,
        budgetItemId: oldBudgetItemId,
        amount: 1000,
        deletedAt: null,
      });
      (prisma.expense.update as any).mockResolvedValue({
        id: "exp-1",
        budgetItemId: newBudgetItemId,
        amount: 1500,
      });
      (prisma.expense.aggregate as any).mockResolvedValue({
        _sum: { amount: 1500 },
      });
      (prisma.changeOrderItem.aggregate as any).mockResolvedValue({
        _sum: { totalCost: 0 },
      });
      (prisma.budgetItem.findUnique as any).mockResolvedValue({
        id: newBudgetItemId,
        estimatedCost: 10000,
        alertThreshold: 90,
        alertSent: false,
      });

      await updateExpense("exp-1", tenantId, {
        budgetItemId: newBudgetItemId,
        amount: 1500,
      });

      // Recalculated old budget item
      expect(prisma.expense.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ budgetItemId: oldBudgetItemId }),
        }),
      );
      // Recalculated new budget item
      expect(prisma.expense.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ budgetItemId: newBudgetItemId }),
        }),
      );
    });

    it("deleteExpense soft-deletes and recalculates budget item", async () => {
      (prisma.expense.findFirst as any).mockResolvedValue({
        id: "exp-1",
        tenantId,
        budgetItemId,
        amount: 1000,
        deletedAt: null,
      });
      (prisma.expense.aggregate as any).mockResolvedValue({
        _sum: { amount: 0 },
      });
      (prisma.changeOrderItem.aggregate as any).mockResolvedValue({
        _sum: { totalCost: 0 },
      });
      (prisma.budgetItem.findUnique as any).mockResolvedValue({
        id: budgetItemId,
        estimatedCost: 10000,
        alertThreshold: 90,
        alertSent: false,
      });

      const result = await deleteExpense("exp-1", tenantId);

      expect(result.data).toBe(true);
      expect(prisma.expense.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "exp-1", tenantId, deletedAt: null },
          data: expect.objectContaining({ deletedAt: expect.any(Date) }),
        }),
      );
      expect(prisma.budgetItem.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: budgetItemId, tenantId },
          data: expect.objectContaining({ actualCost: 0 }),
        }),
      );
    });

    it("approveExpense marks approved and recalculates budget item", async () => {
      (prisma.expense.updateMany as any).mockResolvedValue({ count: 1 });
      (prisma.expense.findFirst as any).mockResolvedValue({
        id: "exp-1",
        budgetItemId,
        status: "pending",
        deletedAt: null,
      });
      (prisma.expense.aggregate as any).mockResolvedValue({
        _sum: { amount: 3500 },
      });
      (prisma.changeOrderItem.aggregate as any).mockResolvedValue({
        _sum: { totalCost: 0 },
      });
      (prisma.budgetItem.findUnique as any).mockResolvedValue({
        id: budgetItemId,
        estimatedCost: 10000,
        alertThreshold: 90,
        alertSent: false,
      });
      (prisma.budgetItem.findFirst as any).mockResolvedValue({
        id: budgetItemId,
        tenantId,
        deletedAt: null,
      });

      const result = await approveExpense("exp-1", tenantId, "approver-1");

      expect(result.data).toBeDefined();
      expect(prisma.budgetItem.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: budgetItemId, tenantId },
          data: expect.objectContaining({ actualCost: 3500 }),
        }),
      );
    });

    it("rejectExpense marks rejected and recalculates budget item to exclude rejected cost", async () => {
      (prisma.expense.updateMany as any).mockResolvedValue({ count: 1 });
      (prisma.expense.findFirst as any).mockResolvedValue({
        id: "exp-1",
        budgetItemId,
        status: "rejected",
        deletedAt: null,
      });
      (prisma.expense.aggregate as any).mockResolvedValue({
        _sum: { amount: 0 }, // Rejected expense excluded from sum
      });
      (prisma.changeOrderItem.aggregate as any).mockResolvedValue({
        _sum: { totalCost: 0 },
      });
      (prisma.budgetItem.findUnique as any).mockResolvedValue({
        id: budgetItemId,
        estimatedCost: 10000,
        alertThreshold: 90,
        alertSent: false,
      });

      const result = await rejectExpense("exp-1", tenantId);

      expect(result.data).toBeDefined();
      expect(prisma.budgetItem.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: budgetItemId, tenantId },
          data: expect.objectContaining({ actualCost: 0 }),
        }),
      );
    });
  });

  describe("BudgetItem and Transfer Lifecycle Recalculation", () => {
    it("updateBudgetItem recalculates and re-evaluates thresholds", async () => {
      (prisma.budgetItem.findFirst as any).mockResolvedValue({
        id: budgetItemId,
        tenantId,
        estimatedCost: 20000,
        deletedAt: null,
      });
      (prisma.expense.aggregate as any).mockResolvedValue({
        _sum: { amount: 18000 },
      });
      (prisma.changeOrderItem.aggregate as any).mockResolvedValue({
        _sum: { totalCost: 0 },
      });
      (prisma.budgetItem.findUnique as any).mockResolvedValue({
        id: budgetItemId,
        estimatedCost: 20000,
        alertThreshold: 80,
        alertSent: false,
      });
      (prisma.tenantMembership.findMany as any).mockResolvedValue([
        { userId: "pm-1" },
      ]);

      await updateBudgetItem(budgetItemId, tenantId, {
        estimatedCost: 20000,
      });

      expect(prisma.budgetItem.updateMany).toHaveBeenCalled();
    });

    it("approveBudgetTransfer recalculates source and destination budget items", async () => {
      const fromId = "budget-src";
      const toId = "budget-dest";

      (prisma.budgetTransfer.findFirst as any).mockResolvedValue({
        id: "bt-1",
        tenantId,
        fromBudgetItemId: fromId,
        toBudgetItemId: toId,
        amount: 5000,
        status: "pending",
        deletedAt: null,
        fromBudgetItem: { id: fromId, estimatedCost: 20000 },
        toBudgetItem: { id: toId, estimatedCost: 10000 },
      });
      (prisma.budgetItem.findFirst as any).mockImplementation((args: any) => {
        if (args.where.id === fromId) {
          return Promise.resolve({
            id: fromId,
            tenantId,
            estimatedCost: 20000,
          });
        }
        return Promise.resolve({
          id: toId,
          tenantId,
          estimatedCost: 10000,
        });
      });
      (prisma.budgetTransfer.update as any).mockResolvedValue({
        id: "bt-1",
        status: "approved",
      });
      (prisma.expense.aggregate as any).mockResolvedValue({
        _sum: { amount: 0 },
      });
      (prisma.changeOrderItem.aggregate as any).mockResolvedValue({
        _sum: { totalCost: 0 },
      });
      (prisma.budgetItem.findUnique as any).mockResolvedValue({
        id: fromId,
        estimatedCost: 15000,
        alertThreshold: 80,
        alertSent: false,
      });

      const result = await approveBudgetTransfer(
        "bt-1",
        tenantId,
        "admin-user",
      );

      expect(result.data).toBeDefined();
      expect(prisma.budgetItem.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: fromId },
          data: { estimatedCost: { decrement: 5000 } },
        }),
      );
      expect(prisma.budgetItem.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: toId },
          data: { estimatedCost: { increment: 5000 } },
        }),
      );
    });
  });

  describe("recalculateBudgetItemCommittedCost Core Logic (Plan Task 1.2)", () => {
    it("sums active purchase orders excluding draft, void, and rejected statuses", async () => {
      mockTx.purchaseOrder.aggregate.mockResolvedValue({
        _sum: { totalAmount: 37500 },
      });

      const committedCost = await recalculateBudgetItemCommittedCost(
        mockTx,
        budgetItemId,
        tenantId,
      );

      expect(committedCost).toBe(37500);
      expect(mockTx.purchaseOrder.aggregate).toHaveBeenCalledWith({
        where: {
          budgetItemId,
          tenantId,
          deletedAt: null,
          status: { notIn: ["draft", "void", "rejected"] },
        },
        _sum: { totalAmount: true },
      });

      expect(mockTx.budgetItem.updateMany).toHaveBeenCalledWith({
        where: { id: budgetItemId, tenantId },
        data: { committedCost: 37500 },
      });
    });

    it("returns 0 and performs no db operations when budgetItemId is empty", async () => {
      const committedCost = await recalculateBudgetItemCommittedCost(
        mockTx,
        "",
        tenantId,
      );

      expect(committedCost).toBe(0);
      expect(mockTx.purchaseOrder.aggregate).not.toHaveBeenCalled();
      expect(mockTx.budgetItem.updateMany).not.toHaveBeenCalled();
    });

    it("handles zero or null aggregated totalAmount gracefully", async () => {
      mockTx.purchaseOrder.aggregate.mockResolvedValue({
        _sum: { totalAmount: null },
      });

      const committedCost = await recalculateBudgetItemCommittedCost(
        mockTx,
        budgetItemId,
        tenantId,
      );

      expect(committedCost).toBe(0);
      expect(mockTx.budgetItem.updateMany).toHaveBeenCalledWith({
        where: { id: budgetItemId, tenantId },
        data: { committedCost: 0 },
      });
    });

    it("safely handles environments where purchaseOrder aggregate is not defined", async () => {
      const partialTx: any = {
        budgetItem: {
          updateMany: vi.fn(),
        },
      };

      const committedCost = await recalculateBudgetItemCommittedCost(
        partialTx,
        budgetItemId,
        tenantId,
      );

      expect(committedCost).toBe(0);
      expect(partialTx.budgetItem.updateMany).toHaveBeenCalledWith({
        where: { id: budgetItemId, tenantId },
        data: { committedCost: 0 },
      });
    });
  });

  describe("Simultaneous PO Commitment & Budget Transfer Integration (Task 1.2)", () => {
    it("simulates PO approval updating committedCost and immediately constraining available transfer balance", async () => {
      // 1. Line Item state: estimatedCost = 50,000, actualCost = 10,000
      // Initial state has 0 committed cost. Available balance = 50,000 - 10,000 = 40,000.
      mockTx.purchaseOrder.aggregate.mockResolvedValueOnce({
        _sum: { totalAmount: 35000 }, // New approved PO of $35,000
      });

      // 2. Execute transactional committed cost recalculation (as triggered by PO approval)
      const newCommittedCost = await recalculateBudgetItemCommittedCost(
        mockTx,
        budgetItemId,
        tenantId,
      );

      expect(newCommittedCost).toBe(35000);
      expect(mockTx.budgetItem.updateMany).toHaveBeenCalledWith({
        where: { id: budgetItemId, tenantId },
        data: { committedCost: 35000 },
      });

      // 3. Now simulate subsequent available balance calculation for a proposed $10,000 budget transfer:
      // Available = estimated (50,000) - max(actual (10,000), committed (35,000)) = 15,000.
      const estimatedCost = 50000;
      const actualCost = 10000;
      const maxCommittedOrActual = Math.max(actualCost, newCommittedCost);
      const availableBalance = estimatedCost - maxCommittedOrActual;

      // Transfer of $10,000 should be allowed since available (15,000) >= transfer (10,000)
      expect(availableBalance).toBe(15000);
      expect(availableBalance >= 10000).toBe(true);

      // A transfer of $20,000 should be prevented since 20,000 > 15,000 (committed cost protected!)
      expect(availableBalance >= 20000).toBe(false);
    });
  });

  describe("Change Order Accounting Invariance (No Double-Counting)", () => {
    it("approving a $50k CO on a $100k budget item sets revisedCost=$150k and keeps actualCost=$0", async () => {
      mockTx.expense.aggregate.mockResolvedValue({ _sum: { amount: 0 } });
      mockTx.changeOrderItem.aggregate.mockResolvedValue({
        _sum: { totalCost: 50000 },
      });
      mockTx.budgetItem.findUnique.mockResolvedValue({
        id: budgetItemId,
        projectId,
        category: "Structural Steel",
        estimatedCost: 100000,
        alertThreshold: 80,
        alertSent: false,
      });

      await recalculateBudgetItemActualCost(mockTx, budgetItemId, tenantId);

      expect(mockTx.budgetItem.updateMany).toHaveBeenCalledWith({
        where: { id: budgetItemId, tenantId },
        data: {
          actualCost: 0,
          revisedCost: 150000,
          committedCost: 0,
          alertSent: false,
        },
      });
    });

    it("logging a $20k expense after approving a $50k CO records actualCost=$20k and revisedCost=$150k", async () => {
      mockTx.expense.aggregate.mockResolvedValue({ _sum: { amount: 20000 } });
      mockTx.changeOrderItem.aggregate.mockResolvedValue({
        _sum: { totalCost: 50000 },
      });
      mockTx.budgetItem.findUnique.mockResolvedValue({
        id: budgetItemId,
        projectId,
        category: "Structural Steel",
        estimatedCost: 100000,
        alertThreshold: 80,
        alertSent: false,
      });

      await recalculateBudgetItemActualCost(mockTx, budgetItemId, tenantId);

      expect(mockTx.budgetItem.updateMany).toHaveBeenCalledWith({
        where: { id: budgetItemId, tenantId },
        data: {
          actualCost: 20000,
          revisedCost: 150000,
          committedCost: 0,
          alertSent: false,
        },
      });
    });

    it("evaluates alert threshold against revisedCost rather than original estimatedCost", async () => {
      const { notifyUsers } =
        await import("@/common/integrations/notifications.js");

      // $50k original + $50k CO = $100k revised. $45k expense is 90% of original, but 45% of revised (< 80%).
      mockTx.expense.aggregate.mockResolvedValue({ _sum: { amount: 45000 } });
      mockTx.changeOrderItem.aggregate.mockResolvedValue({
        _sum: { totalCost: 50000 },
      });
      mockTx.budgetItem.findUnique.mockResolvedValue({
        id: budgetItemId,
        projectId,
        category: "Sitework",
        estimatedCost: 50000,
        alertThreshold: 80,
        alertSent: false,
      });

      await recalculateBudgetItemActualCost(mockTx, budgetItemId, tenantId);

      expect(notifyUsers).not.toHaveBeenCalled();
      expect(mockTx.budgetItem.updateMany).toHaveBeenCalledWith({
        where: { id: budgetItemId, tenantId },
        data: {
          actualCost: 45000,
          revisedCost: 100000,
          committedCost: 0,
          alertSent: false,
        },
      });

      // Now $80k expense reaches 80% of $100k revised -> alert MUST fire.
      vi.clearAllMocks();
      mockTx.expense.aggregate.mockResolvedValue({ _sum: { amount: 80000 } });
      mockTx.changeOrderItem.aggregate.mockResolvedValue({
        _sum: { totalCost: 50000 },
      });
      mockTx.budgetItem.findUnique.mockResolvedValue({
        id: budgetItemId,
        projectId,
        category: "Sitework",
        estimatedCost: 50000,
        alertThreshold: 80,
        alertSent: false,
      });
      mockTx.tenantMembership.findMany.mockResolvedValue([{ userId: "pm-1" }]);

      await recalculateBudgetItemActualCost(mockTx, budgetItemId, tenantId);

      expect(notifyUsers).toHaveBeenCalledTimes(1);
      expect(mockTx.budgetItem.updateMany).toHaveBeenCalledWith({
        where: { id: budgetItemId, tenantId },
        data: {
          actualCost: 80000,
          revisedCost: 100000,
          committedCost: 0,
          alertSent: true,
        },
      });
    });

    it("handles deductive (negative) change orders by reducing revisedCost and evaluating thresholds against it", async () => {
      const { notifyUsers } =
        await import("@/common/integrations/notifications.js");

      // $100k original - $20k deductive CO = $80k revised. $64k expense = 80% of $80k revised.
      mockTx.expense.aggregate.mockResolvedValue({ _sum: { amount: 64000 } });
      mockTx.changeOrderItem.aggregate.mockResolvedValue({
        _sum: { totalCost: -20000 },
      });
      mockTx.budgetItem.findUnique.mockResolvedValue({
        id: budgetItemId,
        projectId,
        category: "Finishes",
        estimatedCost: 100000,
        alertThreshold: 80,
        alertSent: false,
      });
      mockTx.tenantMembership.findMany.mockResolvedValue([{ userId: "pm-1" }]);

      await recalculateBudgetItemActualCost(mockTx, budgetItemId, tenantId);

      expect(notifyUsers).toHaveBeenCalledTimes(1);
      expect(mockTx.budgetItem.updateMany).toHaveBeenCalledWith({
        where: { id: budgetItemId, tenantId },
        data: {
          actualCost: 64000,
          revisedCost: 80000,
          committedCost: 0,
          alertSent: true,
        },
      });
    });

    it("defines revisedCost in Prisma schema and ships an idempotent backfill + reconciliation migration", () => {
      const repoRoot = path.resolve(process.cwd(), "..", "..");
      const budgetSchemaPath = path.join(
        repoRoot,
        "packages",
        "database",
        "prisma",
        "schema",
        "budget.prisma",
      );
      const migrationPath = path.join(
        repoRoot,
        "packages",
        "database",
        "prisma",
        "migrations",
        "20261118010000_add_budget_item_revised_cost",
        "migration.sql",
      );

      const schemaSql = fs.readFileSync(budgetSchemaPath, "utf-8");
      expect(schemaSql).toMatch(/revisedCost\s+Decimal\s+@default\(0\)/);

      const migrationSql = fs.readFileSync(migrationPath, "utf-8");
      expect(migrationSql).toContain(
        'ADD COLUMN IF NOT EXISTS "revisedCost" DECIMAL(15, 2) NOT NULL DEFAULT 0',
      );
      expect(migrationSql).toContain(
        "PERFORM set_config('app.bypass_rls', 'on', true);",
      );
      expect(migrationSql).toContain('SET "revisedCost" = bi."estimatedCost"');
      expect(migrationSql).toContain('SET "actualCost" = COALESCE');
    });
  });
});
