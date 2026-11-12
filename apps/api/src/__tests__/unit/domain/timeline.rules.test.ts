import { describe, expect, it } from "vitest";
import { detectDependencyCycle } from "@/modules/projects/domain/timeline.rules.js";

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
