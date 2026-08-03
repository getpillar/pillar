/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { generateRiskRadar } from "@/modules/analytics/services/risk-radar.service";
import {
  mockRFI,
  mockInspection,
  mockBudgetItem,
  mockSafetyIncident,
  mockComplianceAlert,
  mockProjectRiskScore,
} from "../test-utils/mock-factories";
import { prisma, Prisma } from "@pillar/database";

vi.mock("@pillar/database", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pillar/database")>();
  return {
    ...actual,
    prisma: {
      rFI: { findMany: vi.fn() },
      inspection: { findMany: vi.fn() },
      purchaseOrder: { findMany: vi.fn() },
      budgetItem: { findMany: vi.fn() },
      safetyIncident: { findMany: vi.fn() },
      complianceAlert: { findMany: vi.fn() },
      insuranceCertificate: { findMany: vi.fn() },
      projectRiskScore: { create: vi.fn() },
    },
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
    vi.mocked(prisma.insuranceCertificate.findMany).mockResolvedValue([]);

    (
      vi.mocked(
        prisma.projectRiskScore.create,
      ) as unknown as import("vitest").MockInstance
    ).mockImplementation(async (args: { data: unknown }) => {
      return mockProjectRiskScore({
        id: "risk-1",
        ...(args.data as Record<string, unknown>),
      });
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
      new Array(6).fill(null).map(() => mockRFI({ id: "rfi" })),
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
      mockBudgetItem({
        estimatedCost: new Prisma.Decimal(100),
        actualCost: new Prisma.Decimal(150),
      }),
      mockBudgetItem({
        estimatedCost: new Prisma.Decimal(200),
        actualCost: new Prisma.Decimal(250),
      }),
      mockBudgetItem({
        estimatedCost: new Prisma.Decimal(50),
        actualCost: new Prisma.Decimal(60),
      }),
      mockBudgetItem({
        estimatedCost: new Prisma.Decimal(1000),
        actualCost: new Prisma.Decimal(1100),
      }),
      mockBudgetItem({
        estimatedCost: new Prisma.Decimal(500),
        actualCost: new Prisma.Decimal(400),
        status: "on_track",
      }),
    ]);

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
      new Array(5).fill(null).map(() => mockSafetyIncident({ id: "incident" })),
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
      new Array(5).fill(null).map(() => mockRFI()),
    ); // 50 schedule
    vi.mocked(prisma.inspection.findMany).mockResolvedValue(
      new Array(3).fill(null).map(() => mockInspection()),
    ); // 60 quality
    vi.mocked(prisma.safetyIncident.findMany).mockResolvedValue(
      new Array(4).fill(null).map(() => mockSafetyIncident()),
    ); // 100 safety
    vi.mocked(prisma.complianceAlert.findMany).mockResolvedValue(
      new Array(2).fill(null).map(() => mockComplianceAlert()),
    ); // 60 compliance
    vi.mocked(prisma.insuranceCertificate.findMany).mockResolvedValue(
      new Array(2).fill(null).map(() => ({ id: "cert-1" }) as any),
    );

    const result = await generateRiskRadar(projectId, tenantId);

    expect(result.overallScore).toBeGreaterThan(50);
    expect(result.trendDirection).toBe("deteriorating");
  });
});
