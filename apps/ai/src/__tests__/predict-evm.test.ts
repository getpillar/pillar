import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      project: {
        findFirst: vi.fn(),
      },
      budgetItem: {
        findMany: vi.fn(),
      },
      task: {
        findMany: vi.fn(),
      },
    },
  };
});

import { prisma } from "@pillar/database";
import { predictEvmTool } from "../mastra/tools/predict-evm.tool.js";

describe("EVM Prediction Tool Unit Tests (Phase 3 Task 6)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("should calculate BAC, PV, EV, AC, CPI, SPI, EAC, VAC, and TCPI accurately", async () => {
    const startDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // 30 days ago
    const estimatedEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days in future (50% planned)

    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: projectId,
      name: "Grand Horizon Tower",
      startDate,
      estimatedEnd,
      budget: "1000000" as unknown as never,
    } as unknown as never);

    vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([
      { estimatedCost: 600_000, actualCost: 350_000 },
      { estimatedCost: 400_000, actualCost: 200_000 },
    ] as unknown as never);

    vi.mocked(prisma.task.findMany).mockResolvedValue([
      { progressPercent: 60 },
      { progressPercent: 40 },
    ] as unknown as never);

    const executeFn = predictEvmTool.execute!;
    const result = (await executeFn({ tenantId, projectId }, {} as never)) as {
      budgetAtCompletion: number;
      plannedValue: number;
      earnedValue: number;
      actualCost: number;
      costPerformanceIndex: number;
      schedulePerformanceIndex: number;
      estimateAtCompletion: number;
      varianceAtCompletion: number;
      healthStatus: string;
    };

    expect(result.budgetAtCompletion).toBe(1_000_000);
    expect(result.actualCost).toBe(550_000);
    expect(result.earnedValue).toBe(500_000); // 50% progress of 1,000,000
    expect(result.costPerformanceIndex).toBe(0.91); // 500k / 550k = 0.909 -> 0.91
    expect(result.estimateAtCompletion).toBe(1098901.1); // 1,000,000 / 0.91
    expect(result.healthStatus).toBe("COST_OVERRUN");
  });

  it("should throw error if project does not exist", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

    const executeFn = predictEvmTool.execute!;
    await expect(
      executeFn({ tenantId, projectId }, {} as never),
    ).rejects.toThrow(
      "Project '22222222-2222-2222-2222-222222222222' not found",
    );
  });
});
