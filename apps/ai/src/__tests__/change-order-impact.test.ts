import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      changeOrder: {
        findMany: vi.fn(),
      },
      budgetItem: {
        aggregate: vi.fn(),
      },
    },
  };
});

import { prisma } from "@pillar/database";
import { analyzeChangeOrderImpactTool } from "../mastra/tools/analyze-change-order-impact.tool.js";

describe("Change Order Impact Tool Unit Tests (Phase 3 Task 4)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("should calculate cost exposure, schedule delay days, and risk levels correctly", async () => {
    vi.mocked(prisma.changeOrder.findMany).mockResolvedValue([
      {
        id: "co-1",
        coNumber: "CO-001",
        title: "Foundation Structural Redesign",
        status: "submitted",
        priority: "high",
        estimatedCost: "25000" as unknown as never,
        approvedCost: "0" as unknown as never,
        scheduleDays: 10,
        subcontractor: { companyName: "Apex Concrete LLC" },
        reason: "Soil instability",
        items: [],
      } as unknown as never,
      {
        id: "co-2",
        coNumber: "CO-002",
        title: "HVAC Ductwork Rerouting",
        status: "approved",
        priority: "medium",
        estimatedCost: "8000" as unknown as never,
        approvedCost: "7500" as unknown as never,
        scheduleDays: 2,
        subcontractor: { companyName: "Cooling Tech Inc" },
        reason: "Clash detection",
        items: [],
      } as unknown as never,
    ]);

    vi.mocked(prisma.budgetItem.aggregate).mockResolvedValue({
      _sum: {
        estimatedCost: 500_000 as unknown as never,
      },
    } as unknown as never);

    const executeFn = analyzeChangeOrderImpactTool.execute!;
    const result = (await executeFn({ tenantId, projectId }, {} as never)) as {
      totalChangeOrders: number;
      pendingChangeOrdersCount: number;
      totalPendingCost: number;
      totalApprovedCost: number;
      totalScheduleDaysImpact: number;
      budgetImpactPercentage: number;
      highRiskChangeOrders: Array<{ id: string; riskLevel: string }>;
    };

    expect(result.totalChangeOrders).toBe(2);
    expect(result.pendingChangeOrdersCount).toBe(1);
    expect(result.totalPendingCost).toBe(25000);
    expect(result.totalApprovedCost).toBe(7500);
    expect(result.totalScheduleDaysImpact).toBe(12);
    expect(result.budgetImpactPercentage).toBe(5);
    expect(result.highRiskChangeOrders).toHaveLength(1);
    expect(result.highRiskChangeOrders[0]?.id).toBe("co-1");
    expect(result.highRiskChangeOrders[0]?.riskLevel).toBe("high");
  });

  it("should handle projects with zero change orders gracefully", async () => {
    vi.mocked(prisma.changeOrder.findMany).mockResolvedValue([]);
    vi.mocked(prisma.budgetItem.aggregate).mockResolvedValue({
      _sum: { estimatedCost: null },
    } as unknown as never);

    const executeFn = analyzeChangeOrderImpactTool.execute!;
    const result = (await executeFn({ tenantId, projectId }, {} as never)) as {
      totalChangeOrders: number;
      pendingChangeOrdersCount: number;
      totalPendingCost: number;
      totalApprovedCost: number;
      totalScheduleDaysImpact: number;
      budgetImpactPercentage: number;
      highRiskChangeOrders: Array<unknown>;
    };

    expect(result.totalChangeOrders).toBe(0);
    expect(result.pendingChangeOrdersCount).toBe(0);
    expect(result.totalPendingCost).toBe(0);
    expect(result.totalApprovedCost).toBe(0);
    expect(result.totalScheduleDaysImpact).toBe(0);
    expect(result.budgetImpactPercentage).toBe(0);
    expect(result.highRiskChangeOrders).toHaveLength(0);
  });
});
