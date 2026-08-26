import { describe, it, expect, vi, beforeEach } from "vitest";
import { analyticsApi } from "@/lib/api/analytics.api";
import { api } from "@/lib/api/core";

vi.mock("@/lib/api/core", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe("EVM Analytics API Client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getPortfolioEVM calls GET /analytics/evm/portfolio", async () => {
    const mockPortfolioResponse = {
      summary: {
        totalProjectsCount: 2,
        totalBudgetAtCompletion: 500000,
        totalPlannedValue: 250000,
        totalEarnedValue: 260000,
        totalActualCost: 240000,
        overallCostVariance: 20000,
        overallScheduleVariance: 10000,
        overallCPI: 1.08,
        overallSPI: 1.04,
        healthCounts: {
          healthy: 2,
          costOverrun: 0,
          scheduleDelay: 0,
          critical: 0,
        },
        projects: [
          {
            projectId: "proj-1",
            projectName: "Skyline Tower",
            plannedProgressPercentage: 50,
            actualProgressPercentage: 52,
            budgetAtCompletion: 300000,
            plannedValue: 150000,
            earnedValue: 156000,
            actualCost: 140000,
            costVariance: 16000,
            scheduleVariance: 6000,
            costPerformanceIndex: 1.11,
            schedulePerformanceIndex: 1.04,
            estimateAtCompletion: 270270,
            varianceAtCompletion: 29730,
            toCompletePerformanceIndex: 0.9,
            healthStatus: "HEALTHY" as const,
          },
        ],
      },
    };

    vi.mocked(api.get).mockResolvedValue({
      data: mockPortfolioResponse,
    } as never);

    const response = await analyticsApi.getPortfolioEVM();

    expect(api.get).toHaveBeenCalledWith("/analytics/evm/portfolio");
    expect(response.summary.totalProjectsCount).toBe(2);
    expect(response.summary.overallCPI).toBe(1.08);
    expect(response.summary.healthCounts.healthy).toBe(2);
  });

  it("getProjectEVM calls GET /analytics/evm/projects/:projectId", async () => {
    const mockProjectResponse = {
      metrics: {
        projectId: "proj-1",
        projectName: "Skyline Tower",
        plannedProgressPercentage: 50,
        actualProgressPercentage: 52,
        budgetAtCompletion: 300000,
        plannedValue: 150000,
        earnedValue: 156000,
        actualCost: 140000,
        costVariance: 16000,
        scheduleVariance: 6000,
        costPerformanceIndex: 1.11,
        schedulePerformanceIndex: 1.04,
        estimateAtCompletion: 270270,
        varianceAtCompletion: 29730,
        toCompletePerformanceIndex: 0.9,
        healthStatus: "HEALTHY" as const,
      },
    };

    vi.mocked(api.get).mockResolvedValue({
      data: mockProjectResponse,
    } as never);

    const response = await analyticsApi.getProjectEVM("proj-1");

    expect(api.get).toHaveBeenCalledWith("/analytics/evm/projects/proj-1");
    expect(response.metrics.projectName).toBe("Skyline Tower");
    expect(response.metrics.costPerformanceIndex).toBe(1.11);
    expect(response.metrics.healthStatus).toBe("HEALTHY");
  });
});
