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
});
