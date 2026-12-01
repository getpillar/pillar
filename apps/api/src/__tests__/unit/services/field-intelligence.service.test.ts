/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as DailyReportService from "@/modules/reports/services/daily-report.service";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      dailyReport: {
        findMany: vi.fn(),
        aggregate: vi.fn(),
        count: vi.fn(),
      },
      weatherDelay: {
        aggregate: vi.fn(),
      },
      concretePour: {
        aggregate: vi.fn(),
      },
      safetyIncident: {
        count: vi.fn(),
      },
      project: {
        findFirst: vi.fn(),
      },
    },
  };
});

describe("Field Intelligence Rollup & Executive Summary Service", () => {
  const tenantId = "tenant-1";
  const projectId = "proj-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getProjectFieldIntelligenceRollup", () => {
    it("should aggregate multi-day headcount, weather delays, and concrete pours at the database layer", async () => {
      vi.mocked(prisma.dailyReport.aggregate).mockResolvedValue({
        _count: { _all: 2 },
        _sum: { workersCount: 25 },
      } as any);
      vi.mocked(prisma.dailyReport.count).mockResolvedValue(1);
      vi.mocked(prisma.dailyReport.findMany).mockResolvedValue([
        { issues: "Minor delivery delay" },
        { issues: "   " },
      ] as any);

      vi.mocked(prisma.weatherDelay.aggregate).mockResolvedValue({
        _count: { _all: 1 },
        _sum: { hoursLost: 4 },
      } as any);

      vi.mocked(prisma.concretePour.aggregate).mockResolvedValue({
        _sum: { volume: 150 },
      } as any);

      vi.mocked(prisma.safetyIncident.count).mockResolvedValue(1);

      const result = await DailyReportService.getProjectFieldIntelligenceRollup(
        projectId,
        tenantId,
      );

      expect(prisma.dailyReport.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId,
            tenantId,
            deletedAt: null,
            issues: { not: null },
          }),
          select: { issues: true },
          orderBy: { reportDate: "desc" },
          take: 100,
        }),
      );
      expect(result.data.totalReportsLogged).toBe(2);
      expect(result.data.signedOffCount).toBe(1);
      expect(result.data.signOffCompliancePercent).toBe(50);
      expect(result.data.totalWorkerHeadcount).toBe(25);
      expect(result.data.estimatedLaborHours).toBe(200); // 25 * 8
      expect(result.data.totalHoursLostToWeather).toBe(4);
      expect(result.data.concretePoursVolumeCY).toBe(150);
      expect(result.data.safetyIncidentsCount).toBe(1);
      expect(result.data.majorIssuesLogged).toEqual(["Minor delivery delay"]);
    });
  });

  describe("generateExecutiveSummary", () => {
    it("should synthesize field rollup into structured owner weekly report with risk flags", async () => {
      vi.mocked(prisma.dailyReport.aggregate).mockResolvedValue({
        _count: { _all: 1 },
        _sum: { workersCount: 12 },
      } as any);
      vi.mocked(prisma.dailyReport.count).mockResolvedValue(1);
      vi.mocked(prisma.dailyReport.findMany).mockResolvedValue([]);

      vi.mocked(prisma.weatherDelay.aggregate).mockResolvedValue({
        _count: { _all: 1 },
        _sum: { hoursLost: 8 },
      } as any);

      vi.mocked(prisma.concretePour.aggregate).mockResolvedValue({
        _sum: { volume: 0 },
      } as any);
      vi.mocked(prisma.safetyIncident.count).mockResolvedValue(0);

      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        name: "Grand Tower",
        code: "GT-100",
      } as any);

      const result = await DailyReportService.generateExecutiveSummary(
        projectId,
        tenantId,
      );

      expect(result.data).toBeDefined();
      expect(result.data?.executiveSummary).toContain("Grand Tower");
      expect(result.data?.highlights.length).toBeGreaterThan(0);
      expect(result.data?.activeRiskFlags).toContain(
        "1 weather delay event(s) caused 8 lost site hours.",
      );
    });
  });
});
