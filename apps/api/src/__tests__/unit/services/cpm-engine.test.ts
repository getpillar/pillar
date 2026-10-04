import { describe, it, expect } from "vitest";
import { calculateCPM } from "@/modules/tasks/domain/cpm.engine";

describe("Critical Path Method (CPM) Engine", () => {
  it("should calculate CPM early/late starts, total float, and critical path for sequential tasks", () => {
    const tasks = [
      { id: "task-1", title: "Excavation", estimatedHours: 16, dependsOn: [] }, // 2 days
      {
        id: "task-2",
        title: "Foundation",
        estimatedHours: 24,
        dependsOn: ["task-1"],
      }, // 3 days
      {
        id: "task-3",
        title: "Framing",
        estimatedHours: 40,
        dependsOn: ["task-2"],
      }, // 5 days
    ];

    const result = calculateCPM(tasks);

    expect(result.totalDurationDays).toBe(10);
    expect(result.criticalPathTaskIds).toEqual(["task-1", "task-2", "task-3"]);

    const t1 = result.tasks.find((t) => t.taskId === "task-1");
    expect(t1?.earlyStartDays).toBe(0);
    expect(t1?.earlyFinishDays).toBe(2);
    expect(t1?.totalFloatDays).toBe(0);
    expect(t1?.isCritical).toBe(true);

    const t2 = result.tasks.find((t) => t.taskId === "task-2");
    expect(t2?.earlyStartDays).toBe(2);
    expect(t2?.earlyFinishDays).toBe(5);
    expect(t2?.totalFloatDays).toBe(0);

    const t3 = result.tasks.find((t) => t.taskId === "task-3");
    expect(t3?.earlyStartDays).toBe(5);
    expect(t3?.earlyFinishDays).toBe(10);
  });

  it("should calculate total float for parallel non-critical branches", () => {
    const tasks = [
      { id: "start", title: "Site Prep", estimatedHours: 8, dependsOn: [] }, // 1 day
      {
        id: "branchA",
        title: "Long Lead Material",
        estimatedHours: 40,
        dependsOn: ["start"],
      }, // 5 days (Critical)
      {
        id: "branchB",
        title: "Permit Filing",
        estimatedHours: 16,
        dependsOn: ["start"],
      }, // 2 days (Non-critical)
      {
        id: "finish",
        title: "Assembly",
        estimatedHours: 16,
        dependsOn: ["branchA", "branchB"],
      }, // 2 days
    ];

    const result = calculateCPM(tasks);

    expect(result.totalDurationDays).toBe(8); // 1 + 5 + 2 = 8
    expect(result.criticalPathTaskIds).toContain("branchA");
    expect(result.criticalPathTaskIds).not.toContain("branchB");

    const bB = result.tasks.find((t) => t.taskId === "branchB");
    expect(bB?.isCritical).toBe(false);
    expect(bB?.totalFloatDays).toBe(3); // 5 - 2 = 3 days float
  });

  it("should output an explicit boolean isCritical flag for EVERY task ID in the network", () => {
    const tasks = [
      { id: "t1", title: "Task 1", estimatedHours: 8, dependsOn: [] },
      { id: "t2", title: "Task 2", estimatedHours: 16, dependsOn: ["t1"] },
      {
        id: "t3",
        title: "Task 3 (Parallel)",
        estimatedHours: 8,
        dependsOn: ["t1"],
      },
      {
        id: "t4",
        title: "Task 4 (Independent)",
        estimatedHours: 8,
        dependsOn: [],
      },
    ];

    const result = calculateCPM(tasks);

    expect(result.tasks.length).toBe(4);
    for (const metric of result.tasks) {
      expect(typeof metric.isCritical).toBe("boolean");
      expect(typeof metric.totalFloatDays).toBe("number");
      expect(typeof metric.freeFloatDays).toBe("number");
      expect(metric.totalFloatDays).toBeGreaterThanOrEqual(0);
      expect(metric.freeFloatDays).toBeGreaterThanOrEqual(0);
      expect(metric.freeFloatDays).toBeLessThanOrEqual(metric.totalFloatDays);

      if (metric.isCritical) {
        expect(metric.totalFloatDays).toBe(0);
        expect(result.criticalPathTaskIds).toContain(metric.taskId);
      } else {
        expect(metric.totalFloatDays).toBeGreaterThan(0);
        expect(result.criticalPathTaskIds).not.toContain(metric.taskId);
      }
    }
  });

  it("should calculate free float correctly for intermediate and terminal nodes", () => {
    // Path 1 (Critical): A (2d) -> B (4d) -> D (2d) = 8 days
    // Path 2 (Slack):    A (2d) -> C (1d) -> D (2d) = 5 days (C has 3d float)
    // C earlyStart = 2, earlyFinish = 3. Successor D earlyStart = 6 (after B finishes at day 6).
    // Free float of C = D.ES (6) - C.EF (3) = 3 days.
    const tasks = [
      { id: "A", title: "Site Prep", estimatedHours: 16, dependsOn: [] }, // 2d
      { id: "B", title: "Critical Wall", estimatedHours: 32, dependsOn: ["A"] }, // 4d
      { id: "C", title: "Minor Plumbing", estimatedHours: 8, dependsOn: ["A"] }, // 1d
      { id: "D", title: "Drywall", estimatedHours: 16, dependsOn: ["B", "C"] }, // 2d
    ];

    const result = calculateCPM(tasks);

    expect(result.totalDurationDays).toBe(8);
    expect(result.criticalPathTaskIds).toEqual(["A", "B", "D"]);

    const metricC = result.tasks.find((t) => t.taskId === "C");
    expect(metricC?.isCritical).toBe(false);
    expect(metricC?.totalFloatDays).toBe(3);
    expect(metricC?.freeFloatDays).toBe(3);
  });

  it("should project calendar dates when task startDate is provided", () => {
    const baseDate = new Date("2026-10-01T00:00:00.000Z");
    const tasks = [
      {
        id: "t1",
        title: "Site Prep",
        startDate: baseDate,
        dueDate: new Date("2026-10-03T00:00:00.000Z"), // 2 days
        dependsOn: [],
      },
      {
        id: "t2",
        title: "Concrete",
        estimatedHours: 24, // 3 days
        dependsOn: ["t1"],
      },
    ];

    const result = calculateCPM(tasks);

    expect(result.totalDurationDays).toBe(5);
    expect(result.projectStartDate).toBe(baseDate.toISOString());
    expect(result.projectFinishDate).toBe(
      new Date("2026-10-06T00:00:00.000Z").toISOString(),
    );

    const t1Metric = result.tasks.find((t) => t.taskId === "t1");
    expect(t1Metric?.earlyStartDate).toBe(baseDate.toISOString());
    expect(t1Metric?.earlyFinishDate).toBe(
      new Date("2026-10-03T00:00:00.000Z").toISOString(),
    );
  });

  it("should safely detect cycles without entering an infinite loop", () => {
    const tasks = [
      { id: "t1", title: "Cycle 1", estimatedHours: 8, dependsOn: ["t2"] },
      { id: "t2", title: "Cycle 2", estimatedHours: 8, dependsOn: ["t1"] },
    ];

    const result = calculateCPM(tasks);

    expect(result.hasCycle).toBe(true);
    expect(result.tasks.length).toBe(2);
  });
});
