import { describe, it, expect } from "vitest";
import { calculateCapacitySummary } from "@/modules/labor/domain/capacity.rules.js";

describe("Capacity Rules", () => {
  it("computes totalWorkers and totalHoursAvailable identically from workerAggregate and workers list", () => {
    const startDate = new Date("2026-11-02T00:00:00.000Z");
    const endDate = new Date("2026-11-06T00:00:00.000Z"); // 5 days -> 5 workdays
    const shifts = [
      {
        projectId: "proj-1",
        projectName: "Tower A",
        workerId: "w-1",
        hoursScheduled: 24,
      },
      {
        projectId: "proj-1",
        projectName: "Tower A",
        workerId: "w-2",
        hoursScheduled: 16,
      },
    ];

    const fromWorkers = calculateCapacitySummary({
      startDate,
      endDate,
      workers: [
        { maxHoursPerWeek: 40 },
        { maxHoursPerWeek: 40 },
        { maxHoursPerWeek: 30 },
      ],
      shifts,
    });

    const fromAggregate = calculateCapacitySummary({
      startDate,
      endDate,
      workerAggregate: { count: 3, totalMaxHoursPerWeek: 110 },
      shifts,
    });

    expect(fromAggregate).toEqual(fromWorkers);
    expect(fromAggregate).toEqual({
      totalWorkers: 3,
      totalHoursScheduled: 40,
      totalHoursAvailable: 110,
      projects: [
        {
          projectId: "proj-1",
          projectName: "Tower A",
          workersAssigned: 2,
          hoursScheduled: 40,
        },
      ],
    });
  });
});
