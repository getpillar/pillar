/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as ChangeOrderService from "@/modules/change-orders/services/change-order.service";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      project: {
        findFirst: vi.fn(),
      },
      budgetItem: {
        findMany: vi.fn(),
      },
      changeOrder: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        aggregate: vi.fn(),
      },
      changeOrderItem: {
        createMany: vi.fn(),
        findMany: vi.fn(),
        updateMany: vi.fn(),
      },
      paymentApplication: {
        findMany: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
    },
    runInTransaction: vi.fn((cb) => cb(prisma)),
  };
});

vi.mock("@/common/utils/sequence.util.js", () => ({
  generateSequence: vi.fn().mockResolvedValue("CO-001"),
}));

vi.mock("@/modules/budget/services/budget-recalc.service.js", () => ({
  recalculateBudgetItemActualCost: vi.fn().mockResolvedValue(true),
}));

describe("Change Order & Budget Reconciliation Service", () => {
  const tenantId = "tenant-1";
  const projectId = "proj-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("createChangeOrder", () => {
    it("should create a change order with changeOrderType default pco", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as any);
      vi.mocked(prisma.changeOrder.create).mockResolvedValue({
        id: "co-1",
        coNumber: "CO-001",
      } as any);
      vi.mocked(prisma.changeOrder.findFirst).mockResolvedValue({
        id: "co-1",
        coNumber: "CO-001",
        changeOrderType: "pco",
      } as any);

      const result = await ChangeOrderService.createChangeOrder({
        tenantId,
        userId: "user-1",
        projectId,
        title: "Foundation Revision",
        changeOrderType: "pco",
      });

      expect(result.data).toBeDefined();
      expect(prisma.changeOrder.create).toHaveBeenCalled();
    });
  });

  describe("getProjectBudgetVariance", () => {
    it("should calculate original budget, net approved COs, revised budget, and projected variance", async () => {
      vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([
        { id: "b1", estimatedCost: 100000, actualCost: 20000 },
        { id: "b2", estimatedCost: 50000, actualCost: 10000 },
      ] as any);

      vi.mocked(prisma.changeOrder.aggregate)
        .mockResolvedValueOnce({ _sum: { approvedCost: 25000 } } as any) // approved COs
        .mockResolvedValueOnce({ _sum: { estimatedCost: 10000 } } as any); // pending COs

      const result = await ChangeOrderService.getProjectBudgetVariance(
        projectId,
        tenantId,
      );

      expect(result.data.originalBudget).toBe(150000);
      expect(result.data.netApprovedCOs).toBe(25000);
      expect(result.data.revisedBudget).toBe(175000);
      expect(result.data.actualCost).toBe(30000);
      expect(result.data.projectedVariance).toBe(145000);
    });
  });

  describe("approveChangeOrder & PayApp Sync", () => {
    it("should recalculate budget items and propagate netChangeByChangeOrders to open payment applications with tenantId scoping", async () => {
      const mockCO = {
        id: "co-1",
        projectId,
        tenantId,
        status: "submitted",
        estimatedCost: 15000,
        items: [{ budgetItemId: "b1" }],
      };

      vi.mocked(prisma.changeOrder.findFirst)
        .mockResolvedValueOnce(mockCO as any)
        .mockResolvedValueOnce({ ...mockCO, status: "approved" } as any);

      vi.mocked(prisma.changeOrder.updateMany).mockResolvedValue({
        count: 1,
      } as any);

      vi.mocked(prisma.changeOrder.aggregate).mockResolvedValue({
        _sum: { approvedCost: 15000 },
      } as any);

      vi.mocked(prisma.paymentApplication.findMany).mockResolvedValue([
        {
          id: "app-1",
          originalContractSum: 100000,
          totalEarnedLessRetainage: 30000,
        },
      ] as any);

      vi.mocked(prisma.paymentApplication.updateMany).mockResolvedValue({
        count: 1,
      } as any);

      const result = await ChangeOrderService.approveChangeOrder(
        "co-1",
        tenantId,
        "user-1",
        { approvedCost: 15000 },
      );

      expect(result.data?.status).toBe("approved");
      expect(prisma.changeOrder.updateMany).toHaveBeenCalledWith({
        where: {
          id: "co-1",
          tenantId,
          status: { in: ["submitted", "under_review"] },
          deletedAt: null,
        },
        data: expect.objectContaining({ status: "approved" }),
      });
      expect(prisma.paymentApplication.updateMany).toHaveBeenCalledWith({
        where: { id: "app-1", tenantId },
        data: {
          netChangeByChangeOrders: 15000,
          contractSumToDate: 115000,
          balanceToFinish: 85000,
        },
      });
    });
  });
});
