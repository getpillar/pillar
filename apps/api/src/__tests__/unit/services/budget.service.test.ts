/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import {
  getBudgetItemById,
  getBudgetSummary,
} from "@/modules/budget/services/budget.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
    },
    budgetItem: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      createMany: vi.fn(),
      updateMany: vi.fn(),
    },
    expense: {
      findMany: vi.fn(),
    },
    task: {
      findMany: vi.fn(),
    },
  },
  runInTransaction: vi.fn((fn: any) => fn(prisma)),
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
  },
}));

describe("BudgetService - Enterprise Endpoints", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";
  const itemId = "33333333-3333-3333-3333-333333333333";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getBudgetItemById", () => {
    it("returns budget item with full relations when found", async () => {
      const mockItem = {
        id: itemId,
        tenantId,
        projectId,
        category: "concrete",
        description: "Foundation pour",
        estimatedCost: "25000",
        actualCost: "10000",
        costCode: { id: "cc-1", code: "03-3000", description: "Concrete" },
        expenses: [
          { id: "exp-1", amount: "5000", description: "Batch 1" },
          { id: "exp-2", amount: "5000", description: "Batch 2" },
        ],
        transfersFrom: [],
        transfersTo: [],
      };

      vi.mocked(prisma.budgetItem.findFirst).mockResolvedValueOnce(
        mockItem as any,
      );

      const result = await getBudgetItemById(itemId, tenantId);

      expect(result.data).toEqual(mockItem);
      expect(result.error).toBeUndefined();
      expect(prisma.budgetItem.findFirst).toHaveBeenCalledWith({
        where: { id: itemId, tenantId, deletedAt: null },
        include: {
          costCode: true,
          expenses: {
            where: { deletedAt: null },
            orderBy: { expenseDate: "desc" },
            take: 20,
          },
          transfersFrom: {
            where: { deletedAt: null },
            orderBy: { createdAt: "desc" },
          },
          transfersTo: {
            where: { deletedAt: null },
            orderBy: { createdAt: "desc" },
          },
        },
      });
    });

    it("returns NOT_FOUND when budget item does not exist or is soft-deleted", async () => {
      vi.mocked(prisma.budgetItem.findFirst).mockResolvedValueOnce(null);

      const result = await getBudgetItemById(itemId, tenantId);

      expect(result.error).toBe("NOT_FOUND");
      expect(result.data).toBeUndefined();
    });
  });

  describe("getBudgetSummary", () => {
    it("returns cached summary immediately on cache hit", async () => {
      const cachedSummary = {
        currency: "USD",
        totalBudget: 100000,
        totalEstimated: 90000,
        totalRevised: 90000,
        totalActual: 45000,
        totalVariance: 45000,
        variancePercent: 50,
        isOverBudget: false,
        percentSpent: "50.0",
        itemCount: 4,
      };

      vi.mocked(cacheService.get).mockResolvedValueOnce(cachedSummary);

      const result = await getBudgetSummary(projectId, tenantId);

      expect(result.data).toEqual(cachedSummary);
      expect(prisma.project.findFirst).not.toHaveBeenCalled();
    });

    it("calculates lightweight summary and caches result on cache miss", async () => {
      vi.mocked(cacheService.get).mockResolvedValueOnce(null);

      const mockProject = {
        id: projectId,
        tenantId,
        currency: "USD",
        budget: "200000",
        budgetItems: [
          { estimatedCost: "60000", actualCost: "35000" },
          { estimatedCost: "40000", actualCost: "25000" },
        ],
      };

      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce(
        mockProject as any,
      );

      const result = await getBudgetSummary(projectId, tenantId);

      expect(result.data).toEqual({
        currency: "USD",
        totalBudget: 200000,
        totalEstimated: 100000,
        totalRevised: 100000,
        totalActual: 60000,
        totalVariance: 40000,
        variancePercent: 40,
        isOverBudget: false,
        percentSpent: "60.0",
        itemCount: 2,
      });

      expect(cacheService.set).toHaveBeenCalledWith(
        `analytics:${tenantId}:${projectId}:budget:summary`,
        result.data,
        300,
      );
    });

    it("evaluates variance and percentSpent against revisedCost when approved COs adjust budget items", async () => {
      vi.mocked(cacheService.get).mockResolvedValueOnce(null);

      const mockProject = {
        id: projectId,
        tenantId,
        currency: "USD",
        budget: "200000",
        budgetItems: [
          // Original $100k + $50k approved CO = $150k revised; $120k actual is under revised budget
          {
            estimatedCost: "100000",
            revisedCost: "150000",
            actualCost: "120000",
          },
        ],
      };

      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce(
        mockProject as any,
      );

      const result = await getBudgetSummary(projectId, tenantId);

      expect(result.data).toEqual({
        currency: "USD",
        totalBudget: 200000,
        totalEstimated: 100000,
        totalRevised: 150000,
        totalActual: 120000,
        totalVariance: 30000,
        variancePercent: 20,
        isOverBudget: false,
        percentSpent: "80.0",
        itemCount: 1,
      });
    });

    it("handles zero estimated cost gracefully without division by zero", async () => {
      vi.mocked(cacheService.get).mockResolvedValueOnce(null);

      const mockProject = {
        id: projectId,
        tenantId,
        currency: "USD",
        budget: null,
        budgetItems: [{ estimatedCost: "0", actualCost: "5000" }],
      };

      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce(
        mockProject as any,
      );

      const result = await getBudgetSummary(projectId, tenantId);

      expect(result.data).toEqual({
        currency: "USD",
        totalBudget: 0,
        totalEstimated: 0,
        totalRevised: 0,
        totalActual: 5000,
        totalVariance: -5000,
        variancePercent: 0,
        isOverBudget: true,
        percentSpent: 0,
        itemCount: 1,
      });
    });

    it("returns NOT_FOUND when project does not exist", async () => {
      vi.mocked(cacheService.get).mockResolvedValueOnce(null);
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce(null);

      const result = await getBudgetSummary(projectId, tenantId);

      expect(result.error).toBe("NOT_FOUND");
      expect(result.data).toBeUndefined();
    });
  });
});
