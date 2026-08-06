import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      weatherDelay: {
        findMany: vi.fn(),
      },
      task: {
        findMany: vi.fn(),
      },
    },
  };
});

import { prisma } from "@pillar/database";
import { analyzeWeatherScheduleImpactTool } from "../mastra/tools/analyze-weather-schedule-impact.tool.js";

describe("Weather Delay Correlation Tool Unit Tests (Phase 3 Task 5)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const projectId = "22222222-2222-2222-2222-222222222222";

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("should aggregate weather delay hours, correlate active tasks, and calculate severity", async () => {
    const delayDate = new Date("2026-04-10T00:00:00.000Z");

    vi.mocked(prisma.weatherDelay.findMany).mockResolvedValue([
      {
        id: "delay-1",
        delayDate,
        weatherType: "rain",
        hoursLost: "8.0" as unknown as never,
        fullDayLost: true,
        description: "Heavy downpour halted outdoor concrete pouring",
        impactedTrades: "Concrete, Framing",
        reportedToOwner: false,
        dailyReport: null,
      } as unknown as never,
      {
        id: "delay-2",
        delayDate,
        weatherType: "wind",
        hoursLost: "4.0" as unknown as never,
        fullDayLost: false,
        description: "High gusts prevented tower crane operation",
        impactedTrades: "Steel Erection",
        reportedToOwner: true,
        dailyReport: null,
      } as unknown as never,
    ]);

    vi.mocked(prisma.task.findMany).mockResolvedValue([
      {
        id: "task-101",
        title: "Foundation Concrete Pour - Phase 2",
        status: "in_progress",
        startDate: new Date("2026-04-01T00:00:00.000Z"),
        dueDate: new Date("2026-04-20T00:00:00.000Z"),
      } as unknown as never,
    ]);

    const executeFn = analyzeWeatherScheduleImpactTool.execute!;
    const result = (await executeFn(
      { tenantId, projectId, weatherType: "all" },
      {} as never,
    )) as {
      totalWeatherDelayEvents: number;
      totalHoursLost: number;
      totalFullDaysLost: number;
      unreportedToOwnerCount: number;
      severityLevel: string;
      impactedTrades: string[];
      delaysByWeatherType: Array<{ weatherType: string; hoursLost: number }>;
      scheduleTaskCorrelations: Array<{ taskId: string; taskTitle: string }>;
    };

    expect(result.totalWeatherDelayEvents).toBe(2);
    expect(result.totalHoursLost).toBe(12);
    expect(result.totalFullDaysLost).toBe(1);
    expect(result.unreportedToOwnerCount).toBe(1);
    expect(result.severityLevel).toBe("medium");
    expect(result.impactedTrades).toContain("Concrete");
    expect(result.impactedTrades).toContain("Steel Erection");
    expect(result.scheduleTaskCorrelations).toHaveLength(2); // 2 delays overlapping task-101
    expect(result.scheduleTaskCorrelations[0]?.taskId).toBe("task-101");
  });

  it("should categorize severe weather events (e.g. hurricane or flooding) as critical", async () => {
    vi.mocked(prisma.weatherDelay.findMany).mockResolvedValue([
      {
        id: "delay-hurricane",
        delayDate: new Date("2026-05-01"),
        weatherType: "flooding",
        hoursLost: "16.0" as unknown as never,
        fullDayLost: true,
        description: "Flash flood inundated lower level excavation",
        impactedTrades: "Earthwork",
        reportedToOwner: false,
        dailyReport: null,
      } as unknown as never,
    ]);

    vi.mocked(prisma.task.findMany).mockResolvedValue([]);

    const executeFn = analyzeWeatherScheduleImpactTool.execute!;
    const result = (await executeFn({ tenantId, projectId }, {} as never)) as {
      severityLevel: string;
    };

    expect(result.severityLevel).toBe("critical");
  });
});
