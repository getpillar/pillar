/* eslint-disable @typescript-eslint/no-explicit-any */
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
        aggregate: vi.fn(),
      },
      budgetItem: {
        findFirst: vi.fn(),
        update: vi.fn(),
      },
      purchaseOrder: {
        aggregate: vi.fn(),
      },
    },
  };
});

vi.mock("@pillar/database", () => ({
  prisma: {
    budgetTransfer: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn().mockResolvedValue(1),
      create: vi.fn(),
      update: vi.fn(),
      aggregate: vi.fn(),
    },
    budgetItem: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    purchaseOrder: {
      aggregate: vi.fn(),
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

describe("Budget Transfer Service & Concurrency", () => {
  const tenantId = "tenant-1";
  const userId = "user-1";
  const projectId = "proj-1";

  beforeEach(() => {
    vi.clearAllMocks();
    mockTx.purchaseOrder.aggregate.mockResolvedValue({
      _sum: { totalAmount: 0 },
    });
    mockTx.budgetTransfer.aggregate.mockResolvedValue({ _sum: { amount: 0 } });
    mockTx.budgetItem.findFirst.mockResolvedValue({
      id: "item-1",
      estimatedCost: 2000,
      actualCost: 0,
    } as unknown as Awaited<ReturnType<typeof prisma.budgetItem.findFirst>>);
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

  describe("calculateAvailableBudgetItemBalance (True Line-Item Available Balance)", () => {
    it("returns null if budget item does not exist or is soft-deleted", async () => {
      mockTx.budgetItem.findFirst.mockResolvedValueOnce(null);

      const result =
        await BudgetTransferService.calculateAvailableBudgetItemBalance(
          mockTx as unknown as BudgetTransferService.DbClient,
          "missing-item",
          tenantId,
        );

      expect(result).toBeNull();
    });

    it("correctly deducts committed purchase orders when committedCost > actualCost", async () => {
      // estimatedCost: 10,000, actualCost: 2,000, committedCost: 6,000, pendingTransfers: 1,000
      // Available = 10,000 - max(2,000, 6,000) - 1,000 = 3,000
      mockTx.budgetItem.findFirst.mockResolvedValueOnce({
        id: "item-1",
        estimatedCost: 10000,
        actualCost: 2000,
      } as unknown as Awaited<ReturnType<typeof prisma.budgetItem.findFirst>>);

      mockTx.purchaseOrder.aggregate.mockResolvedValueOnce({
        _sum: { totalAmount: 6000 },
      });

      mockTx.budgetTransfer.aggregate.mockResolvedValueOnce({
        _sum: { amount: 1000 },
      });

      const result =
        await BudgetTransferService.calculateAvailableBudgetItemBalance(
          mockTx as unknown as BudgetTransferService.DbClient,
          "item-1",
          tenantId,
        );

      expect(result).toEqual({
        estimatedCost: 10000,
        revisedCost: 10000,
        actualCost: 2000,
        committedCost: 6000,
        pendingTransfersOut: 1000,
        availableBalance: 3000,
      });

      expect(mockTx.purchaseOrder.aggregate).toHaveBeenCalledWith({
        where: {
          budgetItemId: "item-1",
          tenantId,
          deletedAt: null,
          status: { notIn: ["draft", "void"] },
        },
        _sum: { totalAmount: true },
      });
    });

    it("correctly deducts actual cost when actualCost > committedCost", async () => {
      // estimatedCost: 10,000, actualCost: 7,000, committedCost: 4,000, pendingTransfers: 500
      // Available = 10,000 - max(7,000, 4,000) - 500 = 2,500
      mockTx.budgetItem.findFirst.mockResolvedValueOnce({
        id: "item-1",
        estimatedCost: 10000,
        actualCost: 7000,
      } as unknown as Awaited<ReturnType<typeof prisma.budgetItem.findFirst>>);

      mockTx.purchaseOrder.aggregate.mockResolvedValueOnce({
        _sum: { totalAmount: 4000 },
      });

      mockTx.budgetTransfer.aggregate.mockResolvedValueOnce({
        _sum: { amount: 500 },
      });

      const result =
        await BudgetTransferService.calculateAvailableBudgetItemBalance(
          mockTx as unknown as BudgetTransferService.DbClient,
          "item-1",
          tenantId,
        );

      expect(result).toEqual({
        estimatedCost: 10000,
        revisedCost: 10000,
        actualCost: 7000,
        committedCost: 4000,
        pendingTransfersOut: 500,
        availableBalance: 2500,
      });
    });

    it("computes availableBalance against revisedCost when approved COs adjust the line ", async () => {
      // estimatedCost: 10,000, revisedCost: 15,000 (+5k CO), actualCost: 7,000, committedCost: 4,000, pendingTransfers: 500
      // Available = 15,000 - max(7,000, 4,000) - 500 = 7,500
      mockTx.budgetItem.findFirst.mockResolvedValueOnce({
        id: "item-1",
        estimatedCost: 10000,
        revisedCost: 15000,
        actualCost: 7000,
      } as unknown as Awaited<ReturnType<typeof prisma.budgetItem.findFirst>>);

      mockTx.purchaseOrder.aggregate.mockResolvedValueOnce({
        _sum: { totalAmount: 4000 },
      });

      mockTx.budgetTransfer.aggregate.mockResolvedValueOnce({
        _sum: { amount: 500 },
      });

      const result =
        await BudgetTransferService.calculateAvailableBudgetItemBalance(
          mockTx as unknown as BudgetTransferService.DbClient,
          "item-1",
          tenantId,
        );

      expect(result).toEqual({
        estimatedCost: 10000,
        revisedCost: 15000,
        actualCost: 7000,
        committedCost: 4000,
        pendingTransfersOut: 500,
        availableBalance: 7500,
      });
    });

    it("excludes specified transfer ID from pendingTransfersOut when approving", async () => {
      mockTx.budgetItem.findFirst.mockResolvedValueOnce({
        id: "item-1",
        estimatedCost: 10000,
        actualCost: 1000,
      } as unknown as Awaited<ReturnType<typeof prisma.budgetItem.findFirst>>);

      mockTx.purchaseOrder.aggregate.mockResolvedValueOnce({
        _sum: { totalAmount: 1000 },
      });

      mockTx.budgetTransfer.aggregate.mockResolvedValueOnce({
        _sum: { amount: 0 },
      });

      await BudgetTransferService.calculateAvailableBudgetItemBalance(
        mockTx as unknown as BudgetTransferService.DbClient,
        "item-1",
        tenantId,
        "bt-approving-id",
      );

      expect(mockTx.budgetTransfer.aggregate).toHaveBeenCalledWith({
        where: {
          fromBudgetItemId: "item-1",
          tenantId,
          deletedAt: null,
          status: "pending",
          id: { not: "bt-approving-id" },
        },
        _sum: { amount: true },
      });
    });
  });

  describe("createBudgetTransfer with Committed Costs & Pending Transfers (TOCTOU Prevention)", () => {
    it("rejects transfer with INSUFFICIENT_FUNDS when committed purchase orders reduce available balance", async () => {
      // Source item has estimatedCost: 5,000 (passes pre-check for amount: 3,000)
      // but committed purchase orders of 4,000 leave only 1,000 available.
      vi.mocked(prisma.budgetItem.findFirst)
        .mockResolvedValueOnce({
          id: "item-1",
          estimatedCost: 5000,
          description: "Labor",
        } as unknown as Awaited<ReturnType<typeof prisma.budgetItem.findFirst>>)
        .mockResolvedValueOnce({
          id: "item-2",
          estimatedCost: 10000,
          description: "Materials",
        } as unknown as Awaited<
          ReturnType<typeof prisma.budgetItem.findFirst>
        >);

      mockTx.budgetItem.findFirst.mockResolvedValueOnce({
        id: "item-1",
        estimatedCost: 5000,
        actualCost: 0,
      } as unknown as Awaited<ReturnType<typeof prisma.budgetItem.findFirst>>);

      mockTx.purchaseOrder.aggregate.mockResolvedValueOnce({
        _sum: { totalAmount: 4000 },
      });

      mockTx.budgetTransfer.aggregate.mockResolvedValueOnce({
        _sum: { amount: 0 },
      });

      const res = await BudgetTransferService.createBudgetTransfer({
        tenantId,
        userId,
        projectId,
        fromBudgetItemId: "item-1",
        toBudgetItemId: "item-2",
        amount: 3000,
        reason: "Shift funds",
      });

      expect(res).toEqual({ error: "INSUFFICIENT_FUNDS" });
      expect(mockTx.budgetTransfer.create).not.toHaveBeenCalled();
    });

    it("rejects transfer with INSUFFICIENT_FUNDS when other pending transfers out consume available balance", async () => {
      // Source item has estimatedCost: 5,000, but pending transfers of 3,500 leave only 1,500 available.
      vi.mocked(prisma.budgetItem.findFirst)
        .mockResolvedValueOnce({
          id: "item-1",
          estimatedCost: 5000,
          description: "Labor",
        } as unknown as Awaited<ReturnType<typeof prisma.budgetItem.findFirst>>)
        .mockResolvedValueOnce({
          id: "item-2",
          estimatedCost: 10000,
          description: "Materials",
        } as unknown as Awaited<
          ReturnType<typeof prisma.budgetItem.findFirst>
        >);

      mockTx.budgetItem.findFirst.mockResolvedValueOnce({
        id: "item-1",
        estimatedCost: 5000,
        actualCost: 0,
      } as unknown as Awaited<ReturnType<typeof prisma.budgetItem.findFirst>>);

      mockTx.purchaseOrder.aggregate.mockResolvedValueOnce({
        _sum: { totalAmount: 0 },
      });

      mockTx.budgetTransfer.aggregate.mockResolvedValueOnce({
        _sum: { amount: 3500 },
      });

      const res = await BudgetTransferService.createBudgetTransfer({
        tenantId,
        userId,
        projectId,
        fromBudgetItemId: "item-1",
        toBudgetItemId: "item-2",
        amount: 2000,
        reason: "Shift funds",
      });

      expect(res).toEqual({ error: "INSUFFICIENT_FUNDS" });
      expect(mockTx.budgetTransfer.create).not.toHaveBeenCalled();
    });
  });

  describe("approveBudgetTransfer with Interim Commitments (Phase 4.1)", () => {
    it("rejects approval with INSUFFICIENT_FUNDS when committed POs reduce balance below transfer amount", async () => {
      const mockTransfer = {
        id: "bt-1",
        transferNumber: "BT-0001",
        fromBudgetItemId: "item-1",
        toBudgetItemId: "item-2",
        amount: 3000,
        status: "pending",
        requestedById: "user-req",
        fromBudgetItem: { estimatedCost: 5000 },
        toBudgetItem: { estimatedCost: 1000 },
      };

      vi.mocked(prisma.budgetTransfer.findFirst).mockResolvedValue(
        mockTransfer as unknown as Awaited<
          ReturnType<typeof prisma.budgetTransfer.findFirst>
        >,
      );
      mockTx.budgetTransfer.findFirst.mockResolvedValue(mockTransfer);

      // In-transaction item check
      mockTx.budgetItem.findFirst.mockResolvedValueOnce({
        id: "item-1",
        estimatedCost: 5000,
        actualCost: 0,
      } as unknown as Awaited<ReturnType<typeof prisma.budgetItem.findFirst>>);

      // Interim committed POs = $4,000, leaving only $1,000 available (< $3,000 transfer amount)
      mockTx.purchaseOrder.aggregate.mockResolvedValueOnce({
        _sum: { totalAmount: 4000 },
      });

      mockTx.budgetTransfer.aggregate.mockResolvedValueOnce({
        _sum: { amount: 0 },
      });

      const res = await BudgetTransferService.approveBudgetTransfer(
        "bt-1",
        tenantId,
        userId,
      );

      expect(res).toEqual({ error: "INSUFFICIENT_FUNDS" });
      expect(mockTx.budgetItem.update).not.toHaveBeenCalled();
      expect(mockTx.budgetTransfer.update).not.toHaveBeenCalled();
    });
  });
});
