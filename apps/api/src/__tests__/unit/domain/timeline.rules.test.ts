import { describe, expect, it } from "vitest";
import {
  detectDependencyCycle,
  extractCriticalPath,
  generateTimelineData,
} from "@/modules/projects/domain/timeline.rules.js";

describe("Timeline Rules - detectDependencyCycle", () => {
  it("detects direct self-dependencies", () => {
    const tasks = [{ id: "task-a", dependsOn: [] }];
    expect(detectDependencyCycle(tasks, "task-a", ["task-a"])).toBe(true);
  });

  it("detects two-node and multi-hop transitive cycles", () => {
    const tasks = [
      { id: "task-a", dependsOn: ["task-b"] },
      { id: "task-b", dependsOn: ["task-c"] },
      { id: "task-c", dependsOn: [] },
    ];

    expect(detectDependencyCycle(tasks, "task-b", ["task-a"])).toBe(true);
    expect(detectDependencyCycle(tasks, "task-c", ["task-a"])).toBe(true);
  });

  it("returns false for valid DAG and diamond dependency structures", () => {
    const tasks = [
      { id: "foundation", dependsOn: [] },
      { id: "framing", dependsOn: ["foundation"] },
      { id: "plumbing", dependsOn: ["framing"] },
      { id: "electrical", dependsOn: ["framing"] },
      { id: "drywall", dependsOn: ["plumbing", "electrical"] },
    ];

    expect(
      detectDependencyCycle(tasks, "drywall", ["plumbing", "electrical"]),
    ).toBe(false);
    expect(detectDependencyCycle(tasks, "inspection", ["drywall"])).toBe(false);
  });

  it("terminates safely when unrelated nodes already contain a cycle", () => {
    const tasks = [
      { id: "corrupt-1", dependsOn: ["corrupt-2"] },
      { id: "corrupt-2", dependsOn: ["corrupt-1"] },
      { id: "clean-task", dependsOn: [] },
    ];

    expect(detectDependencyCycle(tasks, "clean-task", ["corrupt-1"])).toBe(
      false,
    );
  });

  it("allows clearing a self-dependency by passing an empty dependency array", () => {
    const tasks = [{ id: "task-a", dependsOn: ["task-a"] }];
    expect(detectDependencyCycle(tasks, "task-a", [])).toBe(false);
  });
});

describe("Timeline Rules - extractCriticalPath (Point P1-05 CPM Engine)", () => {
  it("returns empty array for empty task input", () => {
    expect(extractCriticalPath([])).toEqual([]);
  });

  it("computes real CPM critical path and topological order for sequential tasks", () => {
    const tasks = [
      {
        id: "t1",
        title: "Site Grading",
        startDate: new Date("2026-06-01"),
        dueDate: new Date("2026-06-03"), // 2 days
        estimatedHours: 16,
        dependsOn: [],
        status: "completed",
      },
      {
        id: "t2",
        title: "Concrete Foundation",
        startDate: new Date("2026-06-03"),
        dueDate: new Date("2026-06-07"), // 4 days
        estimatedHours: 32,
        dependsOn: ["t1"],
        status: "in_progress",
      },
      {
        id: "t3",
        title: "Structural Steel",
        startDate: new Date("2026-06-07"),
        dueDate: new Date("2026-06-10"), // 3 days
        estimatedHours: 24,
        dependsOn: ["t2"],
        status: "pending",
      },
    ];

    const criticalPath = extractCriticalPath(tasks);

    // All sequential tasks are critical in a linear chain
    expect(criticalPath).toHaveLength(3);
    expect(criticalPath.map((t) => t.id)).toEqual(["t1", "t2", "t3"]);

    // Verify task 1 CPM metrics
    expect(criticalPath[0]).toMatchObject({
      id: "t1",
      taskId: "t1",
      title: "Site Grading",
      durationDays: 2,
      earlyStartDays: 0,
      earlyFinishDays: 2,
      lateStartDays: 0,
      lateFinishDays: 2,
      totalFloatDays: 0,
      freeFloatDays: 0,
      isCritical: true,
      status: "completed",
    });

    // Verify task 2 CPM metrics
    expect(criticalPath[1]).toMatchObject({
      id: "t2",
      taskId: "t2",
      title: "Concrete Foundation",
      durationDays: 4,
      earlyStartDays: 2,
      earlyFinishDays: 6,
      lateStartDays: 2,
      lateFinishDays: 6,
      totalFloatDays: 0,
      freeFloatDays: 0,
      isCritical: true,
      status: "in_progress",
    });

    // Verify task 3 CPM metrics
    expect(criticalPath[2]).toMatchObject({
      id: "t3",
      taskId: "t3",
      title: "Structural Steel",
      durationDays: 3,
      earlyStartDays: 6,
      earlyFinishDays: 9,
      lateStartDays: 6,
      lateFinishDays: 9,
      totalFloatDays: 0,
      freeFloatDays: 0,
      isCritical: true,
      status: "pending",
    });
  });

  it("discriminates parallel branches and excludes tasks with positive float from critical path", () => {
    const tasks = [
      {
        id: "start",
        title: "Site Prep",
        estimatedHours: 8, // 1 day
        dependsOn: [],
        status: "completed",
      },
      {
        id: "long-branch",
        title: "Major HVAC Equipment Ordering",
        estimatedHours: 40, // 5 days (Critical)
        dependsOn: ["start"],
        status: "in_progress",
      },
      {
        id: "short-branch",
        title: "Signage Permit",
        estimatedHours: 16, // 2 days (Float = 3 days, non-critical)
        dependsOn: ["start"],
        status: "pending",
      },
      {
        id: "finish",
        title: "Final Inspection",
        estimatedHours: 16, // 2 days
        dependsOn: ["long-branch", "short-branch"],
        status: "pending",
      },
    ];

    const criticalPath = extractCriticalPath(tasks);

    // Only start -> long-branch -> finish are critical
    const criticalIds = criticalPath.map((t) => t.id);
    expect(criticalIds).toEqual(["start", "long-branch", "finish"]);
    expect(criticalIds).not.toContain("short-branch");

    // All returned tasks must have totalFloatDays === 0 and isCritical === true
    for (const t of criticalPath) {
      expect(t.isCritical).toBe(true);
      expect(t.totalFloatDays).toBe(0);
    }
  });

  it("formats dates properly and preserves task dependencies and status", () => {
    const tasks = [
      {
        id: "task-a",
        title: "Task A",
        startDate: "2026-04-01T00:00:00.000Z",
        dueDate: "2026-04-05T00:00:00.000Z",
        estimatedHours: 32,
        dependsOn: [],
        status: "pending",
      },
    ];

    const criticalPath = extractCriticalPath(tasks);
    expect(criticalPath).toHaveLength(1);
    expect(criticalPath[0]?.startDate).toBe("2026-04-01");
    expect(criticalPath[0]?.dueDate).toBe("2026-04-05");
    expect(criticalPath[0]?.status).toBe("pending");
    expect(criticalPath[0]?.id).toBe("task-a");
    expect(criticalPath[0]?.taskId).toBe("task-a");
  });
});

describe("Timeline Rules - generateTimelineData with CPM enrichment", () => {
  it("enriches gantt tasks with CPM float and critical flags and reports summary counts", () => {
    const project = {
      id: "p1",
      name: "Commercial Tower",
      startDate: new Date("2026-01-01"),
      estimatedEnd: new Date("2026-12-31"),
    };

    const tasks = [
      {
        id: "t1",
        parentId: null,
        title: "Permitting",
        status: "completed",
        startDate: new Date("2026-01-01"),
        dueDate: new Date("2026-01-15"),
        progressPercent: 100,
        dependsOn: [],
        color: null,
        assigneeName: "Alice",
        subcontractorName: null,
        hasChildren: false,
        isCritical: true,
        totalFloatDays: 0,
        freeFloatDays: 0,
      },
      {
        id: "t2",
        parentId: null,
        title: "Landscaping Review",
        status: "pending",
        startDate: new Date("2026-01-16"),
        dueDate: new Date("2026-01-20"),
        progressPercent: 0,
        dependsOn: ["t1"],
        color: null,
        assigneeName: "Bob",
        subcontractorName: null,
        hasChildren: false,
        isCritical: false,
        totalFloatDays: 14,
        freeFloatDays: 14,
      },
    ];

    const result = generateTimelineData(project, tasks);

    expect(result.tasks).toHaveLength(2);
    expect(result.tasks[0]?.isCritical).toBe(true);
    expect(result.tasks[0]?.totalFloatDays).toBe(0);
    expect(result.tasks[1]?.isCritical).toBe(false);
    expect(result.tasks[1]?.totalFloatDays).toBe(14);

    expect(result.summary.totalTasks).toBe(2);
    expect(result.summary.completed).toBe(1);
    expect(result.summary.pending).toBe(1);
    expect(result.summary.critical).toBe(1);
  });
});
