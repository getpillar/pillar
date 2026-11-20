import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      budgetItem: {
        aggregate: vi.fn(),
        findMany: vi.fn(),
      },
    },
  };
});

import { prisma } from "@pillar/database";
import { getBudgetStatusTool } from "../mastra/tools/get-budget-status.tool.js";

describe("getBudgetStatusTool (AI-01: Contractual Contingency & Project Settings)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("calculates contingency from actual contingency line items when present", async () => {
    // Total budget: 600,000, Total actual cost: 520,000
    vi.mocked(prisma.budgetItem.aggregate).mockResolvedValue({
      _sum: {
        estimatedCost: 600_000 as unknown as never,
        revisedCost: 600_000 as unknown as never,
        actualCost: 520_000 as unknown as never,
      },
    } as never);

    // No over-budget items
    vi.mocked(prisma.budgetItem.findMany)
      .mockResolvedValueOnce([]) // overBudgetItemsRaw
      .mockResolvedValueOnce([
        {
          id: "item-contingency-1",
          category: "contingency",
          description: "Owner Contingency Reserve",
          estimatedCost: 100_000 as unknown as never,
          revisedCost: 0 as unknown as never,
          actualCost: 20_000 as unknown as never,
        },
      ] as never); // contingencyItemsRaw

    const executeFn = getBudgetStatusTool.execute!;
    const result = (await executeFn({ tenantId, projectId }, {} as never)) as {
      totalBudget: number;
      totalActualCost: number;
      contingencyRemaining: number;
      contingencyMethod: string;
      contingencyPool: number;
      contingencySpent: number;
    };

    expect(result.totalBudget).toBe(600_000);
    expect(result.totalActualCost).toBe(520_000);
    expect(result.contingencyMethod).toBe("line_item");
    expect(result.contingencyPool).toBe(100_000);
    expect(result.contingencySpent).toBe(20_000);
    // Non-contingency budget = 500k, non-contingency actual = 500k -> 0 overrun
    // Contingency remaining = 100k - 20k = 80k
    expect(result.contingencyRemaining).toBe(80_000);
  });

  it("absorbs non-contingency overruns from the line-item contingency pool", async () => {
    // Total budget = 500,000, Total actual cost = 450,000
    // Contingency allocated = 100k, spent = 10k
    // Non-contingency budget = 400k, actual = 440k (overrun = 40k)
    vi.mocked(prisma.budgetItem.aggregate).mockResolvedValue({
      _sum: {
        estimatedCost: 500_000 as unknown as never,
        revisedCost: 500_000 as unknown as never,
        actualCost: 450_000 as unknown as never,
      },
    } as never);

    vi.mocked(prisma.budgetItem.findMany)
      .mockResolvedValueOnce([
        {
          id: "item-framing",
          category: "materials",
          description: "Structural Lumber",
          estimatedCost: 200_000 as unknown as never,
          actualCost: 240_000 as unknown as never,
        },
      ] as never)
      .mockResolvedValueOnce([
        {
          id: "item-contingency-1",
          category: "contingency",
          description: "Contractor Contingency",
          estimatedCost: 100_000 as unknown as never,
          revisedCost: 0 as unknown as never,
          actualCost: 10_000 as unknown as never,
        },
      ] as never);

    const executeFn = getBudgetStatusTool.execute!;
    const result = (await executeFn({ tenantId, projectId }, {} as never)) as {
      overBudgetItemCount: number;
      contingencyRemaining: number;
      contingencyMethod: string;
      contingencyPool: number;
    };

    expect(result.overBudgetItemCount).toBe(1);
    expect(result.contingencyMethod).toBe("line_item");
    expect(result.contingencyPool).toBe(100_000);
    // Direct remaining: 90k - 40k overrun = 50,000
    expect(result.contingencyRemaining).toBe(50_000);
  });

  it("prioritizes revisedCost when change orders or budget transfers modified contingency", async () => {
    vi.mocked(prisma.budgetItem.aggregate).mockResolvedValue({
      _sum: {
        estimatedCost: 500_000 as unknown as never,
        revisedCost: 550_000 as unknown as never,
        actualCost: 300_000 as unknown as never,
      },
    } as never);

    vi.mocked(prisma.budgetItem.findMany)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "item-contingency-1",
          category: "contingency",
          description: "Owner Reserve Pool",
          estimatedCost: 50_000 as unknown as never,
          revisedCost: 75_000 as unknown as never, // Approved change order augmented reserve
          actualCost: 0 as unknown as never,
        },
      ] as never);

    const executeFn = getBudgetStatusTool.execute!;
    const result = (await executeFn({ tenantId, projectId }, {} as never)) as {
      contingencyPool: number;
      contingencyRemaining: number;
      contingencyMethod: string;
    };

    expect(result.contingencyMethod).toBe("line_item");
    expect(result.contingencyPool).toBe(75_000);
    expect(result.contingencyRemaining).toBe(75_000);
  });

  it("uses explicit contingencyRate parameter when no contingency line item exists", async () => {
    // Project with contractual 5% contingency (0.05) instead of hardcoded 10%
    vi.mocked(prisma.budgetItem.aggregate).mockResolvedValue({
      _sum: {
        estimatedCost: 1_000_000 as unknown as never,
        revisedCost: 1_000_000 as unknown as never,
        actualCost: 1_020_000 as unknown as never, // 20k overrun
      },
    } as never);

    vi.mocked(prisma.budgetItem.findMany)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]); // No contingency line item

    const executeFn = getBudgetStatusTool.execute!;
    const result = (await executeFn(
      { tenantId, projectId, contingencyRate: 0.05 },
      {} as never,
    )) as {
      contingencyRemaining: number;
      contingencyMethod: string;
      contingencyPool: number;
      contingencyRate: number;
    };

    expect(result.contingencyMethod).toBe("rate");
    expect(result.contingencyRate).toBe(0.05);
    expect(result.contingencyPool).toBe(50_000); // 5% of 1,000,000
    // 50,000 pool - 20,000 project overrun = 30,000
    expect(result.contingencyRemaining).toBe(30_000);
  });

  it("falls back to default 10% rate when no line item or custom rate is provided", async () => {
    vi.mocked(prisma.budgetItem.aggregate).mockResolvedValue({
      _sum: {
        estimatedCost: 1_000_000 as unknown as never,
        revisedCost: 1_000_000 as unknown as never,
        actualCost: 950_000 as unknown as never,
      },
    } as never);

    vi.mocked(prisma.budgetItem.findMany)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]); // No contingency line item

    const executeFn = getBudgetStatusTool.execute!;
    const result = (await executeFn({ tenantId, projectId }, {} as never)) as {
      contingencyRemaining: number;
      contingencyMethod: string;
      contingencyPool: number;
      contingencyRate: number;
    };

    expect(result.contingencyMethod).toBe("rate");
    expect(result.contingencyRate).toBe(0.1);
    expect(result.contingencyPool).toBe(100_000);
    expect(result.contingencyRemaining).toBe(100_000);
  });

  it("clamps contingency remaining to 0 when overruns exceed available contingency", async () => {
    vi.mocked(prisma.budgetItem.aggregate).mockResolvedValue({
      _sum: {
        estimatedCost: 100_000 as unknown as never,
        revisedCost: 100_000 as unknown as never,
        actualCost: 200_000 as unknown as never, // 100k overrun
      },
    } as never);

    vi.mocked(prisma.budgetItem.findMany)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "item-contingency-1",
          category: "contingency",
          description: "Contingency",
          estimatedCost: 10_000 as unknown as never,
          actualCost: 0 as unknown as never,
        },
      ] as never);

    const executeFn = getBudgetStatusTool.execute!;
    const result = (await executeFn({ tenantId, projectId }, {} as never)) as {
      contingencyRemaining: number;
    };

    expect(result.contingencyRemaining).toBe(0);
  });
});
