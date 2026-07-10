/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { generateRiskRadar } from "../../../modules/analytics/services/risk-radar.service";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      rFI: { findMany: vi.fn() },
      inspection: { findMany: vi.fn() },
      purchaseOrder: { findMany: vi.fn() },
      budgetItem: { findMany: vi.fn() },
      safetyIncident: { findMany: vi.fn() },
      complianceAlert: { findMany: vi.fn() },
      projectRiskScore: { create: vi.fn() },
    },
    Prisma: {},
  };
});

describe("RiskRadar Service", () => {
  const projectId = "proj-123";
  const tenantId = "tenant-123";

  beforeEach(() => {
    vi.clearAllMocks();

    // Default mocks returning empty arrays (no risk)
    vi.mocked(prisma.rFI.findMany).mockResolvedValue([]);
    vi.mocked(prisma.inspection.findMany).mockResolvedValue([]);
    vi.mocked(prisma.purchaseOrder.findMany).mockResolvedValue([]);
    vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([]);
    vi.mocked(prisma.safetyIncident.findMany).mockResolvedValue([]);
    vi.mocked(prisma.complianceAlert.findMany).mockResolvedValue([]);

    (
      vi.mocked(
        prisma.projectRiskScore.create,
      ) as unknown as import("vitest").MockInstance
    ).mockImplementation(async (args: { data: unknown }) => {
      return { id: "risk-1", ...(args.data as Record<string, unknown>) } as any;
    });
  });

  it("should generate a stable risk score of 0 when there are no issues", async () => {
    const result = await generateRiskRadar(projectId, tenantId);

    expect(result.overallScore).toBe(0);
    expect(result.trendDirection).toBe("improving"); // < 20 is improving
    expect(result.scheduleRiskScore).toBe(0);
    expect(result.financialRiskScore).toBe(0);
    expect(result.safetyRiskScore).toBe(0);
    expect(result.qualityRiskScore).toBe(0);
    expect(result.complianceRiskScore).toBe(0);

    const activeRisks = result.activeRisks as {
      category: string;
      severity: string;
      impactScore: number;
    }[];
    expect(activeRisks).toHaveLength(0);
  });

  it("should calculate high schedule risk for overdue RFIs", async () => {
    // 6 overdue RFIs -> 6 * 10 = 60 impact. > 5 is critical severity
    vi.mocked(prisma.rFI.findMany).mockResolvedValue(
      new Array(6).fill({ id: "rfi" }) as any,
    );

    const result = await generateRiskRadar(projectId, tenantId);

    expect(result.scheduleRiskScore).toBe(60);

    const activeRisks = result.activeRisks as {
      category: string;
      severity: string;
      impactScore: number;
    }[];
    expect(activeRisks).toContainEqual(
      expect.objectContaining({
        category: "schedule",
        severity: "critical",
        impactScore: 60,
      }),
    );
  });

  it("should calculate financial risk for budget overruns", async () => {
    // 4 items over budget -> 4 * 15 = 60 impact. > 3 is high severity
    vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([
      { estimatedCost: 100, actualCost: 150 },
      { estimatedCost: 200, actualCost: 250 },
      { estimatedCost: 50, actualCost: 60 },
      { estimatedCost: 1000, actualCost: 1100 },
      { estimatedCost: 500, actualCost: 400 }, // under budget
    ] as any);

    const result = await generateRiskRadar(projectId, tenantId);

    expect(result.financialRiskScore).toBe(60);

    const activeRisks = result.activeRisks as {
      category: string;
      severity: string;
      impactScore: number;
    }[];
    expect(activeRisks).toContainEqual(
      expect.objectContaining({
        category: "financial",
        severity: "high",
        impactScore: 60,
      }),
    );
  });

  it("should calculate critical safety risk and cap at 100", async () => {
    // 5 incidents -> 5 * 25 = 125 impact. Should cap at 100
    vi.mocked(prisma.safetyIncident.findMany).mockResolvedValue(
      new Array(5).fill({ id: "incident" }) as any,
    );

    const result = await generateRiskRadar(projectId, tenantId);

    expect(result.safetyRiskScore).toBe(100); // Capped at 100

    const activeRisks = result.activeRisks as {
      category: string;
      severity: string;
      impactScore: number;
    }[];
    expect(activeRisks).toContainEqual(
      expect.objectContaining({
        category: "safety",
        severity: "critical",
        impactScore: 100,
      }),
    );
  });

  it("should aggregate all risks into a deteriorating trend", async () => {
    // Return items for everything to push overall score > 50
    vi.mocked(prisma.rFI.findMany).mockResolvedValue(
      new Array(5).fill({}) as any,
    ); // 50 schedule
    vi.mocked(prisma.inspection.findMany).mockResolvedValue(
      new Array(3).fill({}) as any,
    ); // 60 quality
    vi.mocked(prisma.safetyIncident.findMany).mockResolvedValue(
      new Array(4).fill({}) as any,
    ); // 100 safety
    vi.mocked(prisma.complianceAlert.findMany).mockResolvedValue(
      new Array(2).fill({}) as any,
    ); // 60 compliance

    const result = await generateRiskRadar(projectId, tenantId);

    expect(result.overallScore).toBeGreaterThan(50);
    expect(result.trendDirection).toBe("deteriorating");
  });
});
