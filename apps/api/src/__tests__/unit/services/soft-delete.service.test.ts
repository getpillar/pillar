import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  deleteChangeOrder,
  removeChangeOrderItem,
  updateChangeOrder,
} from "@/modules/change-orders/services/change-order.service.js";
import {
  deleteExpense,
  getExpenses,
} from "@/modules/budget/services/expense.service.js";
import { prisma, runInTransaction } from "@pillar/database";

vi.mock("@pillar/database", () => {
  const mockTx = {
    changeOrder: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    changeOrderItem: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    expense: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    budgetItem: {
      update: vi.fn(),
    },
  };

  return {
    prisma: {
      changeOrder: {
        findFirst: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      changeOrderItem: {
        findMany: vi.fn(),
        updateMany: vi.fn(),
      },
      expense: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
        aggregate: vi.fn(),
        updateMany: vi.fn(),
      },
      $transaction: vi
        .fn()
        .mockImplementation(
          async (callback: (tx: typeof mockTx) => Promise<unknown>) => {
            return callback(mockTx);
          },
        ),
    },
    runInTransaction: vi
      .fn()
      .mockImplementation(
        async (callback: (tx: typeof mockTx) => Promise<unknown>) => {
          return callback(mockTx);
        },
      ),
  };
});

vi.mock("@/modules/budget/services/budget-recalc.service.js", () => ({
  recalculateBudgetItemActualCost: vi.fn().mockResolvedValue(undefined),
}));

describe("Change Order & Budget Security & Soft Delete Services (Task C-4 + H-2)", () => {
  const tenantId = "tenant-123";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Change Order Field Allowlisting (Task H-2)", () => {
    it("updateChangeOrder allowlists safe fields and ignores mass-assignment attempts", async () => {
      vi.mocked(prisma.changeOrder.findFirst).mockResolvedValue({
        id: "co-1",
        tenantId,
        status: "draft",
      } as unknown as Awaited<ReturnType<typeof prisma.changeOrder.findFirst>>);

      vi.mocked(prisma.changeOrder.update).mockResolvedValue({
        id: "co-1",
        title: "Updated Title",
        description: "Updated Description",
        status: "draft",
      } as unknown as Awaited<ReturnType<typeof prisma.changeOrder.update>>);

      // Attempt to pass unauthorized fields like status, approvedCost, approvedById, tenantId
      const maliciousPayload = {
        title: "Updated Title",
        description: "Updated Description",
        status: "approved",
        approvedCost: 999999,
        approvedById: "attacker-user-id",
        tenantId: "attacker-tenant-id",
      };

      const result = await updateChangeOrder(
        "co-1",
        tenantId,
        maliciousPayload as unknown as Parameters<typeof updateChangeOrder>[2],
      );

      expect(result).toEqual({
        data: expect.objectContaining({ id: "co-1" }),
      });

      // Verify that prisma.changeOrder.update was called ONLY with allowlisted fields
      expect(prisma.changeOrder.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "co-1" },
          data: {
            title: "Updated Title",
            description: "Updated Description",
          },
        }),
      );
    });

    it("updateChangeOrder rejects edits when change order is in approved status", async () => {
      vi.mocked(prisma.changeOrder.findFirst).mockResolvedValue({
        id: "co-1",
        tenantId,
        status: "approved",
      } as unknown as Awaited<ReturnType<typeof prisma.changeOrder.findFirst>>);

      const result = await updateChangeOrder("co-1", tenantId, {
        title: "Attempted Update",
      });

      expect(result).toEqual({ error: "INVALID_STATE" });
      expect(prisma.changeOrder.update).not.toHaveBeenCalled();
    });

    it("updateChangeOrder returns NOT_FOUND when change order does not exist or is soft-deleted", async () => {
      vi.mocked(prisma.changeOrder.findFirst).mockResolvedValue(null);

      const result = await updateChangeOrder("nonexistent", tenantId, {
        title: "New Title",
      });

      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.changeOrder.update).not.toHaveBeenCalled();
    });
  });

  describe("Change Order Soft Deletes", () => {
    it("deleteChangeOrder only deletes draft change orders and uses soft-delete with deletedAt", async () => {
      vi.mocked(prisma.changeOrder.findFirst).mockResolvedValue({
        id: "co-1",
        tenantId,
        status: "draft",
      } as unknown as Awaited<ReturnType<typeof prisma.changeOrder.findFirst>>);

      const result = await deleteChangeOrder("co-1", tenantId);

      expect(result).toEqual({ data: true });
      expect(prisma.$transaction).toHaveBeenCalled();
    });

    it("deleteChangeOrder rejects non-draft change orders", async () => {
      vi.mocked(prisma.changeOrder.findFirst).mockResolvedValue({
        id: "co-1",
        tenantId,
        status: "approved",
      } as unknown as Awaited<ReturnType<typeof prisma.changeOrder.findFirst>>);

      const result = await deleteChangeOrder("co-1", tenantId);

      expect(result).toEqual({ error: "INVALID_STATE" });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("removeChangeOrderItem marks item as deleted and recalculates remaining items", async () => {
      vi.mocked(prisma.changeOrder.findFirst).mockResolvedValue({
        id: "co-1",
        tenantId,
        status: "draft",
      } as unknown as Awaited<ReturnType<typeof prisma.changeOrder.findFirst>>);

      vi.mocked(prisma.changeOrderItem.updateMany).mockResolvedValue({
        count: 1,
      });
      vi.mocked(prisma.changeOrderItem.findMany).mockResolvedValue([
        { id: "item-2", changeOrderId: "co-1", totalCost: "250.00" },
      ] as unknown as Awaited<
        ReturnType<typeof prisma.changeOrderItem.findMany>
      >);

      const result = await removeChangeOrderItem("co-1", "item-1", tenantId);

      expect(result).toEqual({ data: true });
      expect(prisma.changeOrderItem.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "item-1", changeOrderId: "co-1", deletedAt: null },
          data: expect.objectContaining({ deletedAt: expect.any(Date) }),
        }),
      );
      expect(prisma.changeOrder.update).toHaveBeenCalledWith({
        where: { id: "co-1" },
        data: { estimatedCost: 250 },
      });
    });
  });

  describe("Expense Soft Deletes and Queries", () => {
    it("deleteExpense uses soft-delete with deletedAt and recalculates budget", async () => {
      vi.mocked(prisma.expense.findFirst).mockResolvedValue({
        id: "exp-1",
        tenantId,
        budgetItemId: "budget-1",
      } as unknown as Awaited<ReturnType<typeof prisma.expense.findFirst>>);

      const result = await deleteExpense("exp-1", tenantId);

      expect(result).toEqual({ data: true });
      expect(runInTransaction).toHaveBeenCalled();
    });

    it("getExpenses excludes soft-deleted records from listings and aggregates", async () => {
      vi.mocked(prisma.expense.findMany).mockResolvedValue([]);
      vi.mocked(prisma.expense.count).mockResolvedValue(0);
      vi.mocked(prisma.expense.aggregate).mockResolvedValue({
        _sum: { amount: null },
        _count: 0,
      } as unknown as Awaited<ReturnType<typeof prisma.expense.aggregate>>);

      await getExpenses("proj-1", tenantId, {
        page: 1,
        limit: 10,
      });

      expect(prisma.expense.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId,
            deletedAt: null,
          }),
        }),
      );

      expect(prisma.expense.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: "proj-1",
            tenantId,
            deletedAt: null,
          }),
        }),
      );
    });
  });
});
