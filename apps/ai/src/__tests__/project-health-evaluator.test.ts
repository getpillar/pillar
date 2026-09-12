import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      project: {
        findFirst: vi.fn(),
      },
      budgetItem: {
        findMany: vi.fn(),
        aggregate: vi.fn(),
      },
      task: {
        findMany: vi.fn(),
        count: vi.fn(),
      },
      rFI: {
        count: vi.fn(),
      },
      safetyIncident: {
        count: vi.fn(),
      },
      projectRiskScore: {
        findFirst: vi.fn(),
      },
    },
    setDbLogger: vi.fn(),
  };
});

import { prisma } from "@pillar/database";
import { evaluateProjectAIHealth } from "../domain/project-health-evaluator.service.js";

describe("Project AI Health Evaluator Service Unit Tests (Phase 4 Task 4.2)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("should calculate composite health score for a healthy project", async () => {
    const startDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const estimatedEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 50% planned

    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: projectId,
      name: "Harborview Medical Center",
      startDate,
      estimatedEnd,
      budget: "1000000" as unknown as never,
      currency: "USD",
    } as unknown as never);

    // predictEvmTool queries:
    vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([
      { estimatedCost: 1_000_000, actualCost: 450_000 },
    ] as unknown as never);
    vi.mocked(prisma.task.findMany).mockResolvedValue([
      { progressPercent: 55 },
    ] as unknown as never);

    // getRiskRadarTool query:
    vi.mocked(prisma.projectRiskScore.findFirst).mockResolvedValue({
      overallScore: "15.00" as unknown as never,
      trendDirection: "improving",
      scheduleRiskScore: "10.00" as unknown as never,
      financialRiskScore: "12.00" as unknown as never,
      safetyRiskScore: "5.00" as unknown as never,
      complianceRiskScore: "8.00" as unknown as never,
      snapshotDate: new Date(),
    } as unknown as never);

    // operational queries:
    vi.mocked(prisma.task.count)
      .mockResolvedValueOnce(20) // active tasks
      .mockResolvedValueOnce(0); // overdue tasks
    vi.mocked(prisma.budgetItem.aggregate).mockResolvedValue({
      _sum: { estimatedCost: 1_000_000, actualCost: 450_000 },
    } as unknown as never);
    vi.mocked(prisma.rFI.count)
      .mockResolvedValueOnce(2) // open
      .mockResolvedValueOnce(0) // overdue
      .mockResolvedValueOnce(0); // critical overdue
    vi.mocked(prisma.safetyIncident.count)
      .mockResolvedValueOnce(0) // open
      .mockResolvedValueOnce(0) // high/critical
      .mockResolvedValueOnce(0); // osha recordable

    const result = await evaluateProjectAIHealth({ tenantId, projectId });

    expect(result.projectId).toBe(projectId);
    expect(result.projectName).toBe("Harborview Medical Center");
    expect(result.status).toBe("HEALTHY");
    expect(result.compositeScore).toBeGreaterThanOrEqual(80);
    expect(result.evm.costPerformanceIndex).toBeGreaterThanOrEqual(1.0);
    expect(result.riskRadar.overallScore).toBe(15);
    expect(result.operationalFactors.safetyScore).toBe(100);
    expect(result.executiveSummary).toContain("Harborview Medical Center");
    expect(result.recommendedActions.length).toBeGreaterThan(0);
  });

  it("should cap health score at 55 and flag CRITICAL when OSHA recordable incident exists", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: projectId,
      name: "Summit Ridge Plaza",
      startDate: new Date(),
      estimatedEnd: new Date(),
      budget: "500000" as unknown as never,
      currency: "USD",
    } as unknown as never);

    vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([
      { estimatedCost: 500_000, actualCost: 200_000 },
    ] as unknown as never);
    vi.mocked(prisma.task.findMany).mockResolvedValue([
      { progressPercent: 50 },
    ] as unknown as never);
    vi.mocked(prisma.projectRiskScore.findFirst).mockResolvedValue(null);

    // operational: 1 OSHA incident
    vi.mocked(prisma.task.count).mockResolvedValue(0);
    vi.mocked(prisma.budgetItem.aggregate).mockResolvedValue({
      _sum: { estimatedCost: 500_000, actualCost: 200_000 },
    } as unknown as never);
    vi.mocked(prisma.rFI.count).mockResolvedValue(0);
    vi.mocked(prisma.safetyIncident.count)
      .mockResolvedValueOnce(1) // open
      .mockResolvedValueOnce(1) // high/critical
      .mockResolvedValueOnce(1); // OSHA recordable

    const result = await evaluateProjectAIHealth({ tenantId, projectId });

    expect(result.compositeScore).toBeLessThanOrEqual(55);
    expect(["CRITICAL", "OFF_TRACK"]).toContain(result.status);
    const safetyDriver = result.keyRiskDrivers.find(
      (d) => d.category === "safety",
    );
    expect(safetyDriver).toBeDefined();
    expect(safetyDriver?.severity).toBe("critical");
  });

  it("should detect CPI erosion and recommend budget reallocation", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: projectId,
      name: "Metro Tower South",
      startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
      estimatedEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      budget: "1000000" as unknown as never,
      currency: "USD",
    } as unknown as never);

    // High actual cost ($700k) for low progress (30% -> earned value $300k, CPI = 300k/700k = 0.43)
    vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([
      { estimatedCost: 1_000_000, actualCost: 700_000 },
    ] as unknown as never);
    vi.mocked(prisma.task.findMany).mockResolvedValue([
      { progressPercent: 30 },
    ] as unknown as never);
    vi.mocked(prisma.projectRiskScore.findFirst).mockResolvedValue({
      overallScore: "65.00" as unknown as never,
      trendDirection: "deteriorating",
      scheduleRiskScore: "40.00" as unknown as never,
      financialRiskScore: "80.00" as unknown as never,
      safetyRiskScore: "10.00" as unknown as never,
      complianceRiskScore: "15.00" as unknown as never,
      snapshotDate: new Date(),
    } as unknown as never);

    vi.mocked(prisma.task.count).mockResolvedValue(10);
    vi.mocked(prisma.budgetItem.aggregate).mockResolvedValue({
      _sum: { estimatedCost: 1_000_000, actualCost: 700_000 },
    } as unknown as never);
    vi.mocked(prisma.rFI.count).mockResolvedValue(0);
    vi.mocked(prisma.safetyIncident.count).mockResolvedValue(0);

    const result = await evaluateProjectAIHealth({ tenantId, projectId });

    expect(result.evm.costPerformanceIndex).toBeLessThan(0.8);
    expect(result.status).toBe("CRITICAL");
    const costDriver = result.keyRiskDrivers.find(
      (d) => d.id === "cpi-erosion",
    );
    expect(costDriver).toBeDefined();
    const budgetAction = result.recommendedActions.find(
      (a) => a.id === "action-reallocate-budget",
    );
    expect(budgetAction).toBeDefined();
  });

  it("should throw not found error if project does not exist", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

    await expect(
      evaluateProjectAIHealth({ tenantId, projectId }),
    ).rejects.toThrow("not found or access denied");
  });
});
