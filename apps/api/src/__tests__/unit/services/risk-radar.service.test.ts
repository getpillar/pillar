/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { generateRiskRadar } from "@/modules/analytics/services/risk-radar.service";
import { mockProjectRiskScore } from "../test-utils/mock-factories";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pillar/database")>();
  return {
    ...actual,
    prisma: {
      rFI: { findMany: vi.fn(), count: vi.fn() },
      inspection: { findMany: vi.fn(), count: vi.fn() },
      purchaseOrder: { findMany: vi.fn(), count: vi.fn() },
      budgetItem: { findMany: vi.fn(), count: vi.fn() },
      safetyIncident: { findMany: vi.fn(), count: vi.fn() },
      complianceAlert: { findMany: vi.fn(), count: vi.fn() },
      insuranceCertificate: { findMany: vi.fn(), count: vi.fn() },
      projectRiskScore: { create: vi.fn() },
    },
  };
});

describe("RiskRadar Service (DB-2: count() query optimization)", () => {
  const projectId = "proj-123";
  const tenantId = "tenant-123";

  beforeEach(() => {
    vi.clearAllMocks();

    // Default mocks returning 0 (no risk signals)
    vi.mocked(prisma.rFI.findMany).mockResolvedValue([]);
    vi.mocked(prisma.inspection.findMany).mockResolvedValue([]);
    vi.mocked(prisma.purchaseOrder.findMany).mockResolvedValue([]);
    vi.mocked(prisma.budgetItem.findMany).mockResolvedValue([]);
    vi.mocked(prisma.safetyIncident.findMany).mockResolvedValue([]);
    vi.mocked(prisma.complianceAlert.findMany).mockResolvedValue([]);
    vi.mocked(prisma.insuranceCertificate.findMany).mockResolvedValue([]);

    vi.mocked(prisma.rFI.count).mockResolvedValue(0);
    vi.mocked(prisma.inspection.count).mockResolvedValue(0);
    vi.mocked(prisma.purchaseOrder.count).mockResolvedValue(0);
    vi.mocked(prisma.budgetItem.count).mockResolvedValue(0);
    vi.mocked(prisma.safetyIncident.count).mockResolvedValue(0);
    vi.mocked(prisma.complianceAlert.count).mockResolvedValue(0);
    vi.mocked(prisma.insuranceCertificate.count).mockResolvedValue(0);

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
    vi.mocked(prisma.rFI.count).mockResolvedValue(6);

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
    vi.mocked(prisma.budgetItem.count).mockResolvedValue(4);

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
    vi.mocked(prisma.safetyIncident.count).mockResolvedValue(5);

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
    vi.mocked(prisma.rFI.count).mockResolvedValue(5); // 50 schedule
    vi.mocked(prisma.inspection.count).mockResolvedValue(3); // 60 quality
    vi.mocked(prisma.safetyIncident.count).mockResolvedValue(4); // 100 safety
    vi.mocked(prisma.insuranceCertificate.count).mockResolvedValue(2); // 60 compliance

    const result = await generateRiskRadar(projectId, tenantId);

    expect(result.overallScore).toBeGreaterThan(50);
    expect(result.trendDirection).toBe("deteriorating");
  });

  it("executes parallel count() queries and avoids findMany() to eliminate row overfetching (DB-2)", async () => {
    vi.mocked(prisma.rFI.count).mockResolvedValue(2);
    vi.mocked(prisma.inspection.count).mockResolvedValue(1);
    vi.mocked(prisma.purchaseOrder.count).mockResolvedValue(1);
    vi.mocked(prisma.budgetItem.count).mockResolvedValue(1);
    vi.mocked(prisma.safetyIncident.count).mockResolvedValue(1);
    vi.mocked(prisma.insuranceCertificate.count).mockResolvedValue(1);

    await generateRiskRadar(projectId, tenantId);

    // Verify findMany was never called for any model
    expect(prisma.rFI.findMany).not.toHaveBeenCalled();
    expect(prisma.inspection.findMany).not.toHaveBeenCalled();
    expect(prisma.purchaseOrder.findMany).not.toHaveBeenCalled();
    expect(prisma.budgetItem.findMany).not.toHaveBeenCalled();
    expect(prisma.safetyIncident.findMany).not.toHaveBeenCalled();
    expect(prisma.insuranceCertificate.findMany).not.toHaveBeenCalled();

    // Verify count() was called with proper tenant and project scoping
    expect(prisma.rFI.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ projectId, tenantId }),
      }),
    );
    expect(prisma.inspection.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          projectId,
          tenantId,
          result: "failed",
        }),
      }),
    );
    expect(prisma.purchaseOrder.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ projectId, tenantId }),
      }),
    );
    expect(prisma.budgetItem.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          projectId,
          tenantId,
          status: "over_budget",
        }),
      }),
    );
    expect(prisma.safetyIncident.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ projectId, tenantId }),
      }),
    );
    expect(prisma.insuranceCertificate.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId,
          status: { not: "archived" },
        }),
      }),
    );
  });
});
