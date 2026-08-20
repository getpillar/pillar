/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  calculateProjectEVMMetrics,
  getProjectEVMMetrics,
  getPortfolioEVMMetrics,
} from "@/modules/analytics/services/evm.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      project: { findFirst: vi.fn(), findMany: vi.fn() },
      budgetItem: { findMany: vi.fn() },
      task: { findMany: vi.fn() },
    },
  };
});

describe("Earned Value Management (EVM) Engine Service", () => {
  const tenantId = "tenant-evm-1";

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.project.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.project.findMany).mockResolvedValue([]);
    vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([]);
    vi.mocked(prisma.task.findMany).mockResolvedValue([]);
  });

  it("should calculate core EVM metrics, variances, indices, and health status correctly", () => {
    const budgetItems = [
      { estimatedCost: 100000, actualCost: 60000 },
      { estimatedCost: 50000, actualCost: 40000 },
    ]; // BAC = 150,000, AC = 100,000

    const tasks = [{ progressPercent: 50 }, { progressPercent: 50 }]; // Actual Progress = 50% -> EV = 150,000 * 0.5 = 75,000

    const startDate = new Date(Date.now() - 50 * 86400000);
    const endDate = new Date(Date.now() + 50 * 86400000);
    // Mid-project -> Planned progress = 50%, SPI = 1.0 (on schedule)

    const metrics = calculateProjectEVMMetrics(
      "proj-1",
      "Tower Alpha",
      budgetItems,
      tasks,
      startDate,
      endDate,
    );

    expect(metrics.budgetAtCompletion).toBe(150000);
    expect(metrics.actualCost).toBe(100000);
    expect(metrics.actualProgressPercentage).toBe(50);
    expect(metrics.earnedValue).toBe(75000);
    expect(metrics.costVariance).toBe(-25000); // 75,000 - 100,000
    expect(metrics.costPerformanceIndex).toBe(0.75); // 75,000 / 100,000 = 0.75 (COST_OVERRUN)
    expect(metrics.healthStatus).toBe("COST_OVERRUN");
  });

  it("should classify HEALTHY project when CPI and SPI are >= 0.95", () => {
    const budgetItems = [{ estimatedCost: 100000, actualCost: 40000 }]; // AC = 40,000
    const tasks = [{ progressPercent: 60 }]; // EV = 60,000

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 10);
    const endDate = new Date();
    endDate.setDate(endDate.getDate() + 90);

    const metrics = calculateProjectEVMMetrics(
      "proj-healthy",
      "Healthy Project",
      budgetItems,
      tasks,
      startDate,
      endDate,
    );

    expect(metrics.costPerformanceIndex).toBe(1.5); // 60,000 / 40,000 = 1.5
    expect(metrics.schedulePerformanceIndex).toBeGreaterThanOrEqual(0.95);
    expect(metrics.healthStatus).toBe("HEALTHY");
  });

  it("should fetch and compute EVM metrics for a single project", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: "proj-100",
      name: "Project One Hundred",
      startDate: new Date("2026-01-01"),
      endDate: new Date("2026-12-31"),
      budget: 200000,
    } as any);

    vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([
      { estimatedCost: 200000, actualCost: 100000 } as any,
    ]);
    vi.mocked(prisma.task.findMany).mockResolvedValue([
      { progressPercent: 80 } as any,
    ]);

    const response = await getProjectEVMMetrics(tenantId, "proj-100");
    expect(response.data.metrics.projectName).toBe("Project One Hundred");
    expect(response.data.metrics.budgetAtCompletion).toBe(200000);
    expect(response.data.metrics.earnedValue).toBe(160000);
  });

  it("should aggregate portfolio EVM summary across all tenant projects", async () => {
    const startDate = new Date(Date.now() - 10 * 86400000);
    const endDate = new Date(Date.now() + 90 * 86400000);

    vi.mocked(prisma.project.findMany).mockResolvedValue([
      {
        id: "proj-1",
        name: "Project One",
        startDate,
        endDate,
        budget: 100000,
      } as any,
    ]);

    vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([
      { estimatedCost: 100000, actualCost: 50000 } as any,
    ]);
    vi.mocked(prisma.task.findMany).mockResolvedValue([
      { progressPercent: 60 } as any,
    ]);

    const response = await getPortfolioEVMMetrics(tenantId);
    const { summary } = response.data;

    expect(summary.totalProjectsCount).toBe(1);
    expect(summary.totalBudgetAtCompletion).toBe(100000);
    expect(summary.totalEarnedValue).toBe(60000);
    expect(summary.totalActualCost).toBe(50000);
    expect(summary.overallCPI).toBe(1.2);
    expect(summary.healthCounts.healthy).toBe(1);
  });
});
