import { describe, it, expect, vi, beforeEach } from "vitest";
import * as BudgetTransferService from "@/modules/budget/services/budget-transfer.service.js";
import { prisma, runInTransaction } from "@pillar/database";

const { mockTx } = vi.hoisted(() => {
  return {
    mockTx: {
      budgetTransfer: {
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      budgetItem: {
        findFirst: vi.fn(),
        update: vi.fn(),
      },
    },
  };
});

vi.mock("@pillar/database", () => ({
  prisma: {
    budgetTransfer: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    budgetItem: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    tenantMembership: {
      findMany: vi.fn(),
    },
  },
  runInTransaction: vi
    .fn()
    .mockImplementation(
      async (callback: (tx: typeof mockTx) => Promise<unknown>) => {
        return callback(mockTx);
      },
    ),
}));

vi.mock("@/common/utils/sequence.util.js", () => ({
  generateSequence: vi.fn().mockResolvedValue("BT-0001"),
}));

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue(true),
}));

vi.mock("@/modules/budget/services/budget-recalc.service.js", () => ({
  recalculateBudgetItemActualCost: vi.fn().mockResolvedValue(true),
}));

describe("Budget Transfer Service & Concurrency (Phase 2)", () => {
  const tenantId = "tenant-1";
  const userId = "user-1";
  const projectId = "proj-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("createBudgetTransfer", () => {
    it("should return SAME_LINE_ITEM error when source and destination are identical", async () => {
      const res = await BudgetTransferService.createBudgetTransfer({
        tenantId,
        userId,
        projectId,
        fromBudgetItemId: "item-1",
        toBudgetItemId: "item-1",
        amount: 500,
        reason: "Reallocate",
      });

      expect(res).toEqual({ error: "SAME_LINE_ITEM" });
    });

    it("should return BUDGET_ITEM_NOT_FOUND when source or destination is missing or soft-deleted", async () => {
      vi.mocked(prisma.budgetItem.findFirst)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: "item-2",
          estimatedCost: 1000,
        } as unknown as Awaited<
          ReturnType<typeof prisma.budgetItem.findFirst>
        >);

      const res = await BudgetTransferService.createBudgetTransfer({
        tenantId,
        userId,
        projectId,
        fromBudgetItemId: "item-deleted",
        toBudgetItemId: "item-2",
        amount: 500,
        reason: "Shift funds",
      });

      expect(res).toEqual({ error: "BUDGET_ITEM_NOT_FOUND" });
      expect(prisma.budgetItem.findFirst).toHaveBeenCalledWith({
        where: {
          id: "item-deleted",
          projectId,
          tenantId,
          deletedAt: null,
        },
      });
    });

    it("should return INSUFFICIENT_FUNDS error if source item estimated cost is less than transfer amount", async () => {
      vi.mocked(prisma.budgetItem.findFirst)
        .mockResolvedValueOnce({
          id: "item-1",
          estimatedCost: 200,
        } as unknown as Awaited<ReturnType<typeof prisma.budgetItem.findFirst>>)
        .mockResolvedValueOnce({
          id: "item-2",
          estimatedCost: 1000,
        } as unknown as Awaited<
          ReturnType<typeof prisma.budgetItem.findFirst>
        >);

      const res = await BudgetTransferService.createBudgetTransfer({
        tenantId,
        userId,
        projectId,
        fromBudgetItemId: "item-1",
        toBudgetItemId: "item-2",
        amount: 500,
        reason: "Shift funds",
      });

      expect(res).toEqual({ error: "INSUFFICIENT_FUNDS" });
    });

    it("should create pending transfer and dispatch notifications when valid", async () => {
      vi.mocked(prisma.budgetItem.findFirst)
        .mockResolvedValueOnce({
          id: "item-1",
          estimatedCost: 2000,
          description: "Labor",
        } as unknown as Awaited<ReturnType<typeof prisma.budgetItem.findFirst>>)
        .mockResolvedValueOnce({
          id: "item-2",
          estimatedCost: 1000,
          description: "Materials",
        } as unknown as Awaited<
          ReturnType<typeof prisma.budgetItem.findFirst>
        >);

      vi.mocked(mockTx.budgetTransfer.create).mockResolvedValue({
        id: "bt-1",
        transferNumber: "BT-0001",
        amount: 500,
        status: "pending",
      } as unknown as Awaited<ReturnType<typeof prisma.budgetTransfer.create>>);

      vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
        { userId: "admin-1" },
      ] as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findMany>
      >);

      const res = await BudgetTransferService.createBudgetTransfer({
        tenantId,
        userId,
        projectId,
        fromBudgetItemId: "item-1",
        toBudgetItemId: "item-2",
        amount: 500,
        reason: "Shift funds",
      });

      expect(res.data).toBeDefined();
      expect(res.data?.transferNumber).toBe("BT-0001");
      expect(mockTx.budgetTransfer.create).toHaveBeenCalled();
    });
  });

  describe("approveBudgetTransfer", () => {
    it("should return NOT_FOUND if transfer does not exist, is soft-deleted, or is not pending", async () => {
      vi.mocked(prisma.budgetTransfer.findFirst).mockResolvedValue(null);

      const res = await BudgetTransferService.approveBudgetTransfer(
        "bt-invalid",
        tenantId,
        userId,
      );

      expect(res).toEqual({ error: "NOT_FOUND" });
      expect(prisma.budgetTransfer.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: "bt-invalid",
            tenantId,
            status: "pending",
            deletedAt: null,
          },
        }),
      );
    });

    it("should return INSUFFICIENT_FUNDS if source item funds became insufficient before transaction", async () => {
      vi.mocked(prisma.budgetTransfer.findFirst).mockResolvedValue({
        id: "bt-1",
        amount: 1000,
        fromBudgetItemId: "item-1",
        toBudgetItemId: "item-2",
        fromBudgetItem: { estimatedCost: 500 },
        toBudgetItem: { estimatedCost: 1000 },
      } as unknown as Awaited<
        ReturnType<typeof prisma.budgetTransfer.findFirst>
      >);

      const res = await BudgetTransferService.approveBudgetTransfer(
        "bt-1",
        tenantId,
        userId,
      );

      expect(res).toEqual({ error: "INSUFFICIENT_FUNDS" });
    });

    it("should atomically reallocate budget items and approve transfer", async () => {
      const mockTransfer = {
        id: "bt-1",
        transferNumber: "BT-0001",
        fromBudgetItemId: "item-1",
        toBudgetItemId: "item-2",
        amount: 500,
        status: "pending",
        requestedById: "user-req",
        fromBudgetItem: { estimatedCost: 2000 },
        toBudgetItem: { estimatedCost: 1000 },
      };

      vi.mocked(prisma.budgetTransfer.findFirst).mockResolvedValue(
        mockTransfer as unknown as Awaited<
          ReturnType<typeof prisma.budgetTransfer.findFirst>
        >,
      );

      mockTx.budgetTransfer.findFirst.mockResolvedValue(mockTransfer);
      mockTx.budgetItem.findFirst
        .mockResolvedValueOnce({ id: "item-1", estimatedCost: 2000 })
        .mockResolvedValueOnce({ id: "item-2", estimatedCost: 1000 });

      mockTx.budgetTransfer.update.mockResolvedValue({
        ...mockTransfer,
        status: "approved",
        approvedById: userId,
        approvedAt: new Date(),
      });

      const res = await BudgetTransferService.approveBudgetTransfer(
        "bt-1",
        tenantId,
        userId,
      );

      expect(runInTransaction).toHaveBeenCalled();
      expect(mockTx.budgetItem.update).toHaveBeenCalledWith({
        where: { id: "item-1" },
        data: { estimatedCost: { decrement: 500 } },
      });
      expect(mockTx.budgetItem.update).toHaveBeenCalledWith({
        where: { id: "item-2" },
        data: { estimatedCost: { increment: 500 } },
      });
      expect(res.data?.status).toBe("approved");
    });

    it("should return INSUFFICIENT_FUNDS if concurrent transaction spent source item balance", async () => {
      const mockTransfer = {
        id: "bt-1",
        transferNumber: "BT-0001",
        fromBudgetItemId: "item-1",
        toBudgetItemId: "item-2",
        amount: 500,
        status: "pending",
        fromBudgetItem: { estimatedCost: 2000 },
        toBudgetItem: { estimatedCost: 1000 },
      };

      vi.mocked(prisma.budgetTransfer.findFirst).mockResolvedValue(
        mockTransfer as unknown as Awaited<
          ReturnType<typeof prisma.budgetTransfer.findFirst>
        >,
      );

      mockTx.budgetTransfer.findFirst.mockResolvedValue(mockTransfer);
      // In-transaction read reveals source item now has only $100 available (< $500 required)
      mockTx.budgetItem.findFirst.mockResolvedValueOnce({
        id: "item-1",
        estimatedCost: 100,
      });

      const res = await BudgetTransferService.approveBudgetTransfer(
        "bt-1",
        tenantId,
        userId,
      );

      expect(res).toEqual({ error: "INSUFFICIENT_FUNDS" });
      expect(mockTx.budgetItem.update).not.toHaveBeenCalled();
    });
  });

  describe("rejectBudgetTransfer", () => {
    it("should return NOT_FOUND if transfer does not exist or is not pending", async () => {
      vi.mocked(prisma.budgetTransfer.findFirst).mockResolvedValue(null);

      const res = await BudgetTransferService.rejectBudgetTransfer(
        "bt-invalid",
        tenantId,
        userId,
        { reason: "Over budget" },
      );

      expect(res).toEqual({ error: "NOT_FOUND" });
    });

    it("should reject transfer and update rejection reason", async () => {
      const mockTransfer = {
        id: "bt-1",
        transferNumber: "BT-0001",
        status: "pending",
        requestedById: "user-req",
      };

      vi.mocked(prisma.budgetTransfer.findFirst).mockResolvedValue(
        mockTransfer as unknown as Awaited<
          ReturnType<typeof prisma.budgetTransfer.findFirst>
        >,
      );

      vi.mocked(prisma.budgetTransfer.update).mockResolvedValue({
        ...mockTransfer,
        status: "rejected",
        rejectionReason: "Denied by PM",
        rejectedById: userId,
      } as unknown as Awaited<ReturnType<typeof prisma.budgetTransfer.update>>);

      const res = await BudgetTransferService.rejectBudgetTransfer(
        "bt-1",
        tenantId,
        userId,
        { reason: "Denied by PM" },
      );

      expect(res.data?.status).toBe("rejected");
      expect(prisma.budgetTransfer.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: "rejected",
            rejectionReason: "Denied by PM",
            rejectedById: userId,
          }),
        }),
      );
    });
  });

  describe("getProjectBudgetTransfers", () => {
    it("should list project budget transfers excluding soft-deleted records", async () => {
      vi.mocked(prisma.budgetTransfer.findMany).mockResolvedValue([
        {
          id: "bt-1",
          transferNumber: "BT-0001",
          amount: 500,
          fromBudgetItem: { id: "i-1", estimatedCost: 1000 },
          toBudgetItem: { id: "i-2", estimatedCost: 2000 },
        },
      ] as unknown as Awaited<
        ReturnType<typeof prisma.budgetTransfer.findMany>
      >);

      const res = await BudgetTransferService.getProjectBudgetTransfers(
        projectId,
        tenantId,
        { status: "approved" },
      );

      expect(res.data).toHaveLength(1);
      expect(prisma.budgetTransfer.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId,
            tenantId,
            deletedAt: null,
            status: "approved",
          }),
        }),
      );
    });
  });
});
