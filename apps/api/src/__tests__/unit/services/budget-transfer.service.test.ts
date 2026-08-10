/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as BudgetTransferService from "@/modules/budget/services/budget-transfer.service";
import { prisma, runInTransaction } from "@pillar/database";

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
  runInTransaction: vi.fn((cb) => cb(prisma)),
}));

vi.mock("@/common/utils/sequence.util.js", () => ({
  generateSequence: vi.fn().mockResolvedValue("BT-0001"),
}));

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue(true),
}));

describe("Budget Transfer Service", () => {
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

    it("should return INSUFFICIENT_FUNDS error if source item estimated cost is less than transfer amount", async () => {
      vi.mocked(prisma.budgetItem.findFirst)
        .mockResolvedValueOnce({ id: "item-1", estimatedCost: 200 } as any)
        .mockResolvedValueOnce({ id: "item-2", estimatedCost: 1000 } as any);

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
        } as any)
        .mockResolvedValueOnce({
          id: "item-2",
          estimatedCost: 1000,
          description: "Materials",
        } as any);

      vi.mocked(prisma.budgetTransfer.create).mockResolvedValue({
        id: "bt-1",
        transferNumber: "BT-0001",
        amount: 500,
        status: "pending",
      } as any);

      vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
        { userId: "admin-1" },
      ] as any);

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
      expect(prisma.budgetTransfer.create).toHaveBeenCalled();
    });
  });

  describe("approveBudgetTransfer", () => {
    it("should return NOT_FOUND if transfer does not exist or is not pending", async () => {
      vi.mocked(prisma.budgetTransfer.findFirst).mockResolvedValue(null);

      const res = await BudgetTransferService.approveBudgetTransfer(
        "bt-invalid",
        tenantId,
        userId,
      );

      expect(res).toEqual({ error: "NOT_FOUND" });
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
        mockTransfer as any,
      );
      vi.mocked(prisma.budgetTransfer.update).mockResolvedValue({
        ...mockTransfer,
        status: "approved",
        approvedById: userId,
        approvedAt: new Date(),
      } as any);

      const res = await BudgetTransferService.approveBudgetTransfer(
        "bt-1",
        tenantId,
        userId,
      );

      expect(runInTransaction).toHaveBeenCalled();
      expect(prisma.budgetItem.update).toHaveBeenCalledTimes(2);
      expect(res.data?.status).toBe("approved");
    });
  });
});
