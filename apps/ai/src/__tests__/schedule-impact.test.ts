import { describe, it, expect } from "vitest";
import {
  calculateCPMDelayCascade,
  type TaskDependencyNode,
} from "../mastra/tools/get-schedule-impact.tool.js";

describe("CPM Schedule Impact Graph Traversal", () => {
  it("should calculate delay cascade through linear task dependencies", () => {
    const tasks: TaskDependencyNode[] = [
      {
        id: "task-1",
        title: "Excavation",
        priority: "high",
        status: "delayed",
        startDate: new Date("2026-08-[#1]01"),
        dueDate: new Date("2026-08-05"),
        estimatedHours: 40,
        dependsOn: [],
      },
      {
        id: "task-2",
        title: "Foundation Pour",
        priority: "urgent",
        status: "pending",
        startDate: new Date("2026-08-06"),
        dueDate: new Date("2026-08-10"),
        estimatedHours: 40,
        dependsOn: ["task-1"],
      },
      {
        id: "task-3",
        title: "Steel Framing",
        priority: "high",
        status: "pending",
        startDate: new Date("2026-08-11"),
        dueDate: new Date("2026-08-20"),
        estimatedHours: 80,
        dependsOn: ["task-2"],
      },
    ];

    const result = calculateCPMDelayCascade(tasks);

    expect(result.totalDelayedTasks).toBe(1);
    expect(result.criticalPathTasksAffected).toHaveLength(3);
    // task-1 (4 days) + task-2 (4 days) + task-3 (9 days) = 17 days
    expect(result.estimatedDaysDelay).toBeGreaterThanOrEqual(15);
    expect(result.liquidatedDamagesExposureAmount).toBe(
      result.estimatedDaysDelay * 1500,
    );
  });

  it("should handle independent delayed tasks without dependencies", () => {
    const tasks: TaskDependencyNode[] = [
      {
        id: "task-10",
        title: "Site Signage",
        priority: "low",
        status: "delayed",
        startDate: null,
        dueDate: null,
        estimatedHours: 8,
        dependsOn: [],
      },
    ];

    const result = calculateCPMDelayCascade(tasks);

    expect(result.totalDelayedTasks).toBe(1);
    expect(result.criticalPathTasksAffected).toHaveLength(1);
    expect(result.estimatedDaysDelay).toBeGreaterThanOrEqual(1);
    expect(result.liquidatedDamagesExposureAmount).toBe(
      result.estimatedDaysDelay * 1500,
    );
  });

  it("should prevent infinite loops in cyclic dependencies", () => {
    const tasks: TaskDependencyNode[] = [
      {
        id: "task-a",
        title: "Task A",
        priority: "medium",
        status: "blocked",
        startDate: null,
        dueDate: null,
        estimatedHours: 16,
        dependsOn: ["task-b"],
      },
      {
        id: "task-b",
        title: "Task B",
        priority: "medium",
        status: "blocked",
        startDate: null,
        dueDate: null,
        estimatedHours: 16,
        dependsOn: ["task-a"],
      },
    ];

    const result = calculateCPMDelayCascade(tasks);

    expect(result.totalDelayedTasks).toBe(2);
    expect(result.criticalPathTasksAffected.length).toBeLessThanOrEqual(2);
  });
});
