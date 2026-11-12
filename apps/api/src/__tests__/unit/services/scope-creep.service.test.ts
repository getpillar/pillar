import { describe, it, expect, vi, beforeEach } from "vitest";
import { getScopeCreepData } from "@/modules/projects/services/scope-creep.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
    },
    changeOrder: {
      aggregate: vi.fn(),
    },
    rFI: {
      aggregate: vi.fn(),
    },
  },
}));

describe("Scope Creep Service", () => {
  const tenantId = "tenant-scope-1";
  const projectId = "proj-scope-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns NOT_FOUND when project does not exist or is soft-deleted", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

    const result = await getScopeCreepData(projectId, tenantId);

    expect(prisma.project.findFirst).toHaveBeenCalledWith({
      where: { id: projectId, tenantId, deletedAt: null },
      select: { id: true, budget: true, startDate: true, estimatedEnd: true },
    });
    expect(result).toEqual({ error: "NOT_FOUND" });
    expect(prisma.changeOrder.aggregate).not.toHaveBeenCalled();
    expect(prisma.rFI.aggregate).not.toHaveBeenCalled();
  });

  it("aggregates non-deleted approved change orders and open impacted RFIs with alert thresholds", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: projectId,
      budget: 100000,
      startDate: new Date("2026-01-01T00:00:00.000Z"),
      estimatedEnd: new Date("2026-04-11T00:00:00.000Z"), // 100 days
    } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);

    vi.mocked(prisma.changeOrder.aggregate).mockResolvedValue({
      _sum: { approvedCost: 8000, scheduleDays: 4 },
    } as unknown as Awaited<ReturnType<typeof prisma.changeOrder.aggregate>>);

    vi.mocked(prisma.rFI.aggregate)
      .mockResolvedValueOnce({
        _sum: { costAmount: 4000 },
      } as unknown as Awaited<ReturnType<typeof prisma.rFI.aggregate>>)
      .mockResolvedValueOnce({
        _sum: { scheduleDays: 2 },
      } as unknown as Awaited<ReturnType<typeof prisma.rFI.aggregate>>);

    const result = await getScopeCreepData(projectId, tenantId);

    expect(prisma.changeOrder.aggregate).toHaveBeenCalledWith({
      where: {
        projectId,
        tenantId,
        deletedAt: null,
        status: "approved",
      },
      _sum: { approvedCost: true, scheduleDays: true },
    });
    expect(prisma.rFI.aggregate).toHaveBeenNthCalledWith(1, {
      where: {
        projectId,
        tenantId,
        deletedAt: null,
        status: { in: ["open", "under_review"] },
        costImpact: true,
      },
      _sum: { costAmount: true },
    });
    expect(prisma.rFI.aggregate).toHaveBeenNthCalledWith(2, {
      where: {
        projectId,
        tenantId,
        deletedAt: null,
        status: { in: ["open", "under_review"] },
        scheduleImpact: true,
      },
      _sum: { scheduleDays: true },
    });

    expect(result).toEqual({
      data: {
        hasBaseline: true,
        baselineBudget: 100000,
        baselineScheduleDays: 100,
        budgetImpactAmount: 12000,
        budgetCreepPercentage: 12,
        budgetAlertLevel: "critical",
        scheduleImpactDays: 6,
        scheduleCreepPercentage: 6,
        scheduleAlertLevel: "warning",
      },
    });
  });

  it("handles missing baseline gracefully", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: projectId,
      budget: null,
      startDate: null,
      estimatedEnd: null,
    } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);

    vi.mocked(prisma.changeOrder.aggregate).mockResolvedValue({
      _sum: { approvedCost: null, scheduleDays: null },
    } as unknown as Awaited<ReturnType<typeof prisma.changeOrder.aggregate>>);

    vi.mocked(prisma.rFI.aggregate)
      .mockResolvedValueOnce({
        _sum: { costAmount: null },
      } as unknown as Awaited<ReturnType<typeof prisma.rFI.aggregate>>)
      .mockResolvedValueOnce({
        _sum: { scheduleDays: null },
      } as unknown as Awaited<ReturnType<typeof prisma.rFI.aggregate>>);

    const result = await getScopeCreepData(projectId, tenantId);

    expect(result).toEqual({
      data: {
        hasBaseline: false,
        baselineBudget: null,
        baselineScheduleDays: null,
        budgetImpactAmount: 0,
        budgetCreepPercentage: 0,
        budgetAlertLevel: "ok",
        scheduleImpactDays: 0,
        scheduleCreepPercentage: 0,
        scheduleAlertLevel: "ok",
      },
    });
  });
});
