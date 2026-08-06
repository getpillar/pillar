import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      project: {
        findFirst: vi.fn(),
      },
      task: {
        findMany: vi.fn(),
      },
      purchaseOrder: {
        findMany: vi.fn(),
      },
      rFI: {
        findMany: vi.fn(),
      },
      equipmentAssignment: {
        findMany: vi.fn(),
      },
    },
  };
});

import { prisma } from "@pillar/database";
import { detectPredictiveBottlenecksTool } from "../mastra/tools/detect-predictive-bottlenecks.tool.js";

describe("Predictive Bottleneck Detection Tool Unit Tests (Phase 4 Task 3)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("should detect material delivery delays, open RFI blockers, and trade overloads", async () => {
    const now = new Date();
    const taskStart = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000); // 5 days from now
    const poDelivery = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000); // 15 days from now (delay!)

    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: projectId,
      name: "Apex Innovation Tower",
    } as unknown as never);

    vi.mocked(prisma.task.findMany).mockResolvedValue([
      {
        id: "task-1",
        title: "Structural Steel Framing",
        status: "pending",
        priority: "high",
        startDate: taskStart,
        dueDate: null,
        subcontractorId: "sub-1",
        subcontractor: {
          id: "sub-1",
          companyName: "IronClad Erectors",
          trade: "Structural Steel",
        },
      } as unknown as never,
      {
        id: "task-2",
        title: "Steel Decking Installation",
        status: "pending",
        priority: "high",
        startDate: taskStart,
        dueDate: null,
        subcontractorId: "sub-1",
        subcontractor: {
          id: "sub-1",
          companyName: "IronClad Erectors",
          trade: "Structural Steel",
        },
      } as unknown as never,
      {
        id: "task-3",
        title: "Column Connection Welding",
        status: "pending",
        priority: "high",
        startDate: taskStart,
        dueDate: null,
        subcontractorId: "sub-1",
        subcontractor: {
          id: "sub-1",
          companyName: "IronClad Erectors",
          trade: "Structural Steel",
        },
      } as unknown as never,
    ]);

    vi.mocked(prisma.purchaseOrder.findMany).mockResolvedValue([
      {
        id: "po-101",
        poNumber: "PO-9912",
        title: "Grade A Wide Flange Beams",
        status: "approved",
        vendorName: "National Steel Suppliers",
        requiredByDate: taskStart,
        expectedDelivery: poDelivery,
      } as unknown as never,
    ]);

    vi.mocked(prisma.rFI.findMany).mockResolvedValue([
      {
        id: "rfi-202",
        rfiNumber: "RFI-042",
        subject: "Weld Detail Discrepancy at Axis C-4",
        status: "open",
        priority: "urgent",
        dateRequired: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000), // overdue!
        scheduleImpact: true,
      } as unknown as never,
    ]);

    vi.mocked(prisma.equipmentAssignment.findMany).mockResolvedValue([]);

    const executeFn = detectPredictiveBottlenecksTool.execute!;
    const result = (await executeFn(
      { tenantId, projectId, lookaheadDays: 30 },
      {} as never,
    )) as {
      totalBottlenecksDetected: number;
      criticalBottlenecksCount: number;
      highRiskTrade: string | null;
      overallRiskLevel: string;
      bottlenecks: Array<{ category: string; riskLevel: string }>;
    };

    expect(result.totalBottlenecksDetected).toBeGreaterThanOrEqual(3);
    expect(result.criticalBottlenecksCount).toBeGreaterThanOrEqual(2);
    expect(result.overallRiskLevel).toBe("critical");
    expect(result.highRiskTrade).toBe("Structural Steel");
    expect(
      result.bottlenecks.some((b) => b.category === "material_delivery"),
    ).toBe(true);
    expect(
      result.bottlenecks.some((b) => b.category === "subcontractor_overload"),
    ).toBe(true);
    expect(result.bottlenecks.some((b) => b.category === "rfi_delay")).toBe(
      true,
    );
  });

  it("should throw error if project does not exist", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

    const executeFn = detectPredictiveBottlenecksTool.execute!;
    await expect(
      executeFn({ tenantId, projectId, lookaheadDays: 30 }, {} as never),
    ).rejects.toThrow(
      "Project '22222222-2222-2222-2222-222222222222' not found",
    );
  });
});
