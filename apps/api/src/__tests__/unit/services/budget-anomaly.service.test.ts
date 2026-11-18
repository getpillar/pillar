/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  analyzeBudgetAnomalies,
  detectAndAlertBudgetAnomalies,
} from "@/modules/budget/services/budget-anomaly.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      budgetItem: {
        findMany: vi.fn(),
        updateMany: vi.fn(),
      },
      task: { findMany: vi.fn() },
      tenantMembership: { findMany: vi.fn() },
    },
  };
});

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue({ queued: true }),
}));

describe("Budget Burn Rate & Variance Anomaly Detection Service", () => {
  const tenantId = "tenant-100";
  const projectId = "proj-100";

  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([]);
    vi.mocked(prisma.task.findMany).mockResolvedValue([]);
    vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([]);
    vi.mocked(prisma.budgetItem.updateMany).mockResolvedValue({ count: 0 });
  });

  it("should calculate burn rate, detect CRITICAL_OVERRUN and HIGH_BURN_PACE anomalies", async () => {
    vi.mocked(prisma.task.findMany).mockResolvedValue([
      { progressPercent: 30, status: "in_progress" } as any,
      { progressPercent: 30, status: "in_progress" } as any,
    ]);

    vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([
      // Item 1: Over budget ($12,000 actual vs $10,000 estimated = CRITICAL_OVERRUN)
      {
        id: "item-1",
        category: "concrete",
        description: "Foundations Concrete",
        estimatedCost: 10000,
        actualCost: 12000,
        alertThreshold: 80,
      } as any,
      // Item 2: High burn pace (60% spent vs 30% progress = HIGH_BURN_PACE)
      {
        id: "item-2",
        category: "framing",
        description: "Timber Framing",
        estimatedCost: 50000,
        actualCost: 30000,
        alertThreshold: 80,
      } as any,
      // Item 3: On track (10% spent vs 30% progress)
      {
        id: "item-3",
        category: "electrical",
        description: "Rough Electrical",
        estimatedCost: 20000,
        actualCost: 2000,
        alertThreshold: 80,
      } as any,
    ]);

    const response = await analyzeBudgetAnomalies(tenantId, projectId);
    const { summary, anomalies } = response.data;

    expect(summary.totalEstimatedCost).toBe(80000);
    expect(summary.totalActualCost).toBe(44000);
    expect(summary.overallBurnRatePercentage).toBe(55);
    expect(summary.projectProgressPercentage).toBe(30);
    expect(summary.criticalOverrunCount).toBe(1);
    expect(summary.highBurnPaceCount).toBe(1);
    expect(summary.budgetHealthScore).toBeLessThan(100);

    const overrunItem = anomalies.find((a) => a.budgetItemId === "item-1");
    expect(overrunItem?.anomalyType).toBe("CRITICAL_OVERRUN");
    expect(overrunItem?.severity).toBe("critical");

    const highPaceItem = anomalies.find((a) => a.budgetItemId === "item-2");
    expect(highPaceItem?.anomalyType).toBe("HIGH_BURN_PACE");
    expect(highPaceItem?.severity).toBe("warning");
  });

  it("should trigger alerts and update alertSent flag when critical anomalies exist", async () => {
    vi.mocked(prisma.task.findMany).mockResolvedValue([
      { progressPercent: 20, status: "in_progress" } as any,
    ]);

    vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([
      {
        id: "item-over-1",
        category: "steel",
        description: "Structural Steel",
        estimatedCost: 30000,
        actualCost: 35000,
        alertThreshold: 80,
      } as any,
    ]);

    vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
      { userId: "user-pm-1" },
    ] as any);

    const result = await detectAndAlertBudgetAnomalies(tenantId, projectId);

    expect(result.data.alertedCount).toBe(1);
    expect(result.data.anomaliesFound).toBe(1);

    const { notifyUsers } =
      await import("@/common/integrations/notifications.js");
    expect(notifyUsers).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        tenantId,
        userIds: ["user-pm-1"],
        type: "budget_anomaly_alert",
      }),
    );

    expect(prisma.budgetItem.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["item-over-1"] }, tenantId },
      data: { alertSent: true },
    });
  });

  it("should evaluate overrun anomalies against revisedCost so approved COs do not cause false CRITICAL_OVERRUN", async () => {
    vi.mocked(prisma.task.findMany).mockResolvedValue([
      { progressPercent: 70, status: "in_progress" } as any,
    ]);

    vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([
      // Original $100k + $50k CO = $150k revised; $110k actual (73.3% of revised, vs 70% progress) -> healthy!
      {
        id: "item-co-1",
        category: "steel",
        description: "Structural Steel",
        estimatedCost: 100000,
        revisedCost: 150000,
        actualCost: 110000,
        alertThreshold: 85,
      } as any,
    ]);

    const response = await analyzeBudgetAnomalies(tenantId, projectId);
    const { summary, anomalies } = response.data;

    expect(summary.criticalOverrunCount).toBe(0);
    expect(anomalies).toHaveLength(0);
  });
});
