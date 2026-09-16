import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  approveExpense,
  rejectExpense,
  updateExpense,
  transitionExpenseStatus,
} from "@/modules/budget/services/expense.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    expense: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
      aggregate: vi.fn(),
      count: vi.fn(),
    },
    budgetItem: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
  },
  runInTransaction: vi.fn((fn) =>
    fn({
      expense: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findFirst: vi.fn(),
      },
      budgetItem: {
        findUnique: vi.fn(),
        updateMany: vi.fn(),
      },
      changeOrderItem: {
        aggregate: vi.fn(),
      },
    }),
  ),
}));

vi.mock("@/modules/budget/services/budget-recalc.service.js", () => ({
  recalculateBudgetItemActualCost: vi.fn().mockResolvedValue(undefined),
}));

import { prisma, runInTransaction } from "@pillar/database";
import { recalculateBudgetItemActualCost } from "@/modules/budget/services/budget-recalc.service.js";

type ExpenseFindFirstResult = Awaited<
  ReturnType<typeof prisma.expense.findFirst>
>;
type BudgetItemFindFirstResult = Awaited<
  ReturnType<typeof prisma.budgetItem.findFirst>
>;
type TxClient = Parameters<Parameters<typeof runInTransaction>[0]>[0];

describe("Expense Approval & State Machine Service", () => {
  const tenantId = "tenant-test-123";
  const expenseId = "exp-test-456";
  const budgetItemId = "budget-item-789";
  const approverId = "user-approver-001";

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.expense.findFirst).mockReset();
    vi.mocked(runInTransaction).mockReset();
    vi.mocked(runInTransaction).mockImplementation(async (callback) => {
      const txMock = {
        expense: {
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
          findFirst: vi.fn(),
        },
        budgetItem: {
          findUnique: vi.fn(),
          updateMany: vi.fn(),
        },
        changeOrderItem: {
          aggregate: vi.fn(),
        },
      };
      return callback(txMock as unknown as TxClient);
    });
  });

  describe("approveExpense", () => {
    it("returns NOT_FOUND when expense does not exist", async () => {
      vi.mocked(prisma.expense.findFirst).mockResolvedValue(null);

      const result = await approveExpense(expenseId, tenantId, approverId);

      expect(result.error).toBe("NOT_FOUND");
    });

    it("returns INVALID_TRANSITION when expense is already approved", async () => {
      vi.mocked(prisma.expense.findFirst).mockResolvedValue({
        id: expenseId,
        tenantId,
        status: "approved",
        approvedBy: approverId,
        approvedAt: new Date(),
        budgetItemId,
        deletedAt: null,
      } as unknown as ExpenseFindFirstResult);

      const result = await approveExpense(expenseId, tenantId, approverId);

      expect(result.error).toBe("INVALID_TRANSITION");
      expect(result.message).toMatch(/already approved/i);
    });

    it("returns INVALID_TRANSITION when expense is rejected", async () => {
      vi.mocked(prisma.expense.findFirst).mockResolvedValue({
        id: expenseId,
        tenantId,
        status: "rejected",
        budgetItemId,
        deletedAt: null,
      } as unknown as ExpenseFindFirstResult);

      const result = await approveExpense(expenseId, tenantId, approverId);

      expect(result.error).toBe("INVALID_TRANSITION");
    });

    it("successfully approves a pending expense and recalculates budget", async () => {
      vi.mocked(prisma.budgetItem.findFirst).mockResolvedValue({
        id: budgetItemId,
        tenantId,
        deletedAt: null,
      } as unknown as BudgetItemFindFirstResult);

      vi.mocked(prisma.expense.findFirst)
        .mockResolvedValueOnce({
          id: expenseId,
          tenantId,
          status: "pending",
          budgetItemId,
          deletedAt: null,
        } as unknown as ExpenseFindFirstResult)
        .mockResolvedValueOnce({
          id: expenseId,
          tenantId,
          status: "approved",
          approvedBy: approverId,
          approvedAt: new Date("2026-09-03"),
          budgetItemId,
          deletedAt: null,
        } as unknown as ExpenseFindFirstResult);

      vi.mocked(runInTransaction).mockImplementation(async (callback) => {
        const txMock = {
          expense: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            findFirst: vi.fn().mockResolvedValue({
              id: expenseId,
              tenantId,
              status: "approved",
              budgetItemId,
            }),
          },
          budgetItem: {
            findUnique: vi.fn(),
            updateMany: vi.fn(),
          },
          changeOrderItem: {
            aggregate: vi.fn(),
          },
        };
        return callback(txMock as unknown as TxClient);
      });

      const result = await approveExpense(expenseId, tenantId, approverId);

      expect(result.data).toBeDefined();
      expect(recalculateBudgetItemActualCost).toHaveBeenCalledWith(
        expect.anything(),
        budgetItemId,
        tenantId,
      );
    });

    it("returns BUDGET_ITEM_DELETED when assigned budget item was soft-deleted", async () => {
      vi.mocked(prisma.expense.findFirst).mockResolvedValue({
        id: expenseId,
        tenantId,
        status: "pending",
        budgetItemId,
        deletedAt: null,
      } as unknown as ExpenseFindFirstResult);

      vi.mocked(prisma.budgetItem.findFirst).mockResolvedValue(null);

      const result = await approveExpense(expenseId, tenantId, approverId);

      expect(result.error).toBe("BUDGET_ITEM_DELETED");
      expect(result.message).toMatch(/assigned budget item was deleted/i);
      expect(runInTransaction).not.toHaveBeenCalled();
    });

    it("successfully approves a pending expense without budgetItemId", async () => {
      vi.mocked(prisma.expense.findFirst)
        .mockResolvedValueOnce({
          id: expenseId,
          tenantId,
          status: "pending",
          budgetItemId: null,
          deletedAt: null,
        } as unknown as ExpenseFindFirstResult)
        .mockResolvedValueOnce({
          id: expenseId,
          tenantId,
          status: "approved",
          approvedBy: approverId,
          approvedAt: new Date("2026-09-03"),
          budgetItemId: null,
          deletedAt: null,
        } as unknown as ExpenseFindFirstResult);

      vi.mocked(runInTransaction).mockImplementation(async (callback) => {
        const txMock = {
          expense: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            findFirst: vi.fn().mockResolvedValue({
              id: expenseId,
              tenantId,
              status: "approved",
              budgetItemId: null,
            }),
          },
        };
        return callback(txMock as unknown as TxClient);
      });

      const result = await approveExpense(expenseId, tenantId, approverId);

      expect(result.data).toBeDefined();
      expect(prisma.budgetItem.findFirst).not.toHaveBeenCalled();
      expect(recalculateBudgetItemActualCost).not.toHaveBeenCalled();
    });
  });

  describe("rejectExpense", () => {
    it("returns NOT_FOUND when expense does not exist", async () => {
      vi.mocked(prisma.expense.findFirst).mockResolvedValue(null);

      const result = await rejectExpense(expenseId, tenantId, approverId);

      expect(result.error).toBe("NOT_FOUND");
    });

    it("returns INVALID_TRANSITION when expense is already approved", async () => {
      vi.mocked(prisma.expense.findFirst).mockResolvedValue({
        id: expenseId,
        tenantId,
        status: "approved",
        deletedAt: null,
      } as unknown as ExpenseFindFirstResult);

      const result = await rejectExpense(expenseId, tenantId, approverId);

      expect(result.error).toBe("INVALID_TRANSITION");
    });

    it("successfully rejects a pending expense", async () => {
      vi.mocked(prisma.expense.findFirst)
        .mockResolvedValueOnce({
          id: expenseId,
          tenantId,
          status: "pending",
          budgetItemId,
          deletedAt: null,
        } as unknown as ExpenseFindFirstResult)
        .mockResolvedValueOnce({
          id: expenseId,
          tenantId,
          status: "rejected",
          budgetItemId,
          deletedAt: null,
        } as unknown as ExpenseFindFirstResult);

      vi.mocked(runInTransaction).mockImplementation(async (callback) => {
        const txMock = {
          expense: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            findFirst: vi.fn().mockResolvedValue({
              id: expenseId,
              tenantId,
              status: "rejected",
              budgetItemId,
            }),
          },
        };
        return callback(txMock as unknown as TxClient);
      });

      const result = await rejectExpense(expenseId, tenantId, approverId);

      expect(result.data).toBeDefined();
      expect(recalculateBudgetItemActualCost).toHaveBeenCalledWith(
        expect.anything(),
        budgetItemId,
        tenantId,
      );
    });
  });

  describe("updateExpense (Financial Immutability)", () => {
    it("prevents updating an approved expense", async () => {
      vi.mocked(prisma.expense.findFirst).mockResolvedValue({
        id: expenseId,
        tenantId,
        status: "approved",
        deletedAt: null,
      } as unknown as ExpenseFindFirstResult);

      const result = await updateExpense(expenseId, tenantId, { amount: 9999 });

      expect(result.error).toBe("IMMUTABLE_EXPENSE");
      expect(result.message).toMatch(/Only pending expenses may be edited/i);
    });

    it("prevents updating a rejected expense", async () => {
      vi.mocked(prisma.expense.findFirst).mockResolvedValue({
        id: expenseId,
        tenantId,
        status: "rejected",
        deletedAt: null,
      } as unknown as ExpenseFindFirstResult);

      const result = await updateExpense(expenseId, tenantId, { amount: 123 });

      expect(result.error).toBe("IMMUTABLE_EXPENSE");
    });

    it("allows updating a pending expense", async () => {
      vi.mocked(prisma.expense.findFirst)
        .mockResolvedValueOnce({
          id: expenseId,
          tenantId,
          status: "pending",
          projectId: "proj-1",
          budgetItemId,
          deletedAt: null,
        } as unknown as ExpenseFindFirstResult)
        .mockResolvedValueOnce({
          id: expenseId,
          tenantId,
          status: "pending",
          amount: 500,
          deletedAt: null,
        } as unknown as ExpenseFindFirstResult);

      vi.mocked(runInTransaction).mockImplementation(async (callback) => {
        const txMock = {
          expense: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            findFirst: vi.fn().mockResolvedValue({
              id: expenseId,
              status: "pending",
              amount: 500,
            }),
          },
        };
        return callback(txMock as unknown as TxClient);
      });

      const result = await updateExpense(expenseId, tenantId, { amount: 500 });

      expect(result.data).toBeDefined();
    });
  });

  describe("transitionExpenseStatus", () => {
    it("allows reopening a rejected expense to pending", async () => {
      vi.mocked(prisma.expense.findFirst)
        .mockResolvedValueOnce({
          id: expenseId,
          tenantId,
          status: "rejected",
          budgetItemId,
          deletedAt: null,
        } as unknown as ExpenseFindFirstResult)
        .mockResolvedValueOnce({
          id: expenseId,
          tenantId,
          status: "pending",
          approvedBy: null,
          approvedAt: null,
          deletedAt: null,
        } as unknown as ExpenseFindFirstResult);

      vi.mocked(runInTransaction).mockImplementation(async (callback) => {
        const txMock = {
          expense: {
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          },
        };
        return callback(txMock as unknown as TxClient);
      });

      const result = await transitionExpenseStatus(
        expenseId,
        tenantId,
        "pending",
        approverId,
      );

      expect(result).toHaveProperty("data");
      expect((result as { data?: unknown }).data).toBeDefined();
    });
  });
});
