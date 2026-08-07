/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as DailyReportService from "@/modules/reports/services/daily-report.service";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      dailyReport: {
        findMany: vi.fn(),
      },
      weatherDelay: {
        findMany: vi.fn(),
      },
      concretePour: {
        findMany: vi.fn(),
      },
      safetyIncident: {
        findMany: vi.fn(),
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
    it("should aggregate multi-day headcount, weather delays, and concrete pours", async () => {
      vi.mocked(prisma.dailyReport.findMany).mockResolvedValue([
        {
          id: "dr-1",
          workersCount: 10,
          supervisorSignOff: true,
          issues: "Minor delivery delay",
        },
        {
          id: "dr-2",
          workersCount: 15,
          supervisorSignOff: false,
          issues: null,
        },
      ] as any);

      vi.mocked(prisma.weatherDelay.findMany).mockResolvedValue([
        { id: "wd-1", hoursLost: 4, fullDayLost: false },
      ] as any);

      vi.mocked(prisma.concretePour.findMany).mockResolvedValue([
        { id: "cp-1", volume: 150 },
      ] as any);

      vi.mocked(prisma.safetyIncident.findMany).mockResolvedValue([
        { id: "si-1" },
      ] as any);

      const result = await DailyReportService.getProjectFieldIntelligenceRollup(
        projectId,
        tenantId,
      );

      expect(result.data.totalReportsLogged).toBe(2);
      expect(result.data.signedOffCount).toBe(1);
      expect(result.data.signOffCompliancePercent).toBe(50);
      expect(result.data.totalWorkerHeadcount).toBe(25);
      expect(result.data.estimatedLaborHours).toBe(200); // 25 * 8
      expect(result.data.totalHoursLostToWeather).toBe(4);
      expect(result.data.concretePoursVolumeCY).toBe(150);
      expect(result.data.safetyIncidentsCount).toBe(1);
      expect(result.data.majorIssuesLogged).toContain("Minor delivery delay");
    });
  });

  describe("generateExecutiveSummary", () => {
    it("should synthesize field rollup into structured owner weekly report with risk flags", async () => {
      vi.mocked(prisma.dailyReport.findMany).mockResolvedValue([
        { id: "dr-1", workersCount: 12, supervisorSignOff: true, issues: null },
      ] as any);

      vi.mocked(prisma.weatherDelay.findMany).mockResolvedValue([
        { id: "wd-1", hoursLost: 8 },
      ] as any);

      vi.mocked(prisma.concretePour.findMany).mockResolvedValue([]);
      vi.mocked(prisma.safetyIncident.findMany).mockResolvedValue([]);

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
