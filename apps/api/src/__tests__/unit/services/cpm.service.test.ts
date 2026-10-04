/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getProjectCPM,
  isTaskOnCriticalPath,
  getProjectCriticalPath,
  simulateTaskDelay,
} from "@/modules/tasks/services/cpm.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      task: {
        findMany: vi.fn(),
      },
      scheduleBaseline: {
        create: vi.fn(),
        findMany: vi.fn(),
        findFirst: vi.fn(),
      },
    },
  };
});

describe("CPM Shared Analytical Service (Plan Task 1.3)", () => {
  const tenantId = "tenant-cpm-123";
  const projectId = "proj-cpm-456";

  const mockTasks = [
    {
      id: "task-1",
      title: "Excavation",
      estimatedHours: 16, // 2 days
      startDate: new Date("2026-10-01"),
      dueDate: new Date("2026-10-03"),
      dependsOn: [],
      projectId,
      tenantId,
      deletedAt: null,
    },
    {
      id: "task-2",
      title: "Foundation",
      estimatedHours: 32, // 4 days (Critical)
      startDate: new Date("2026-10-03"),
      dueDate: new Date("2026-10-07"),
      dependsOn: ["task-1"],
      projectId,
      tenantId,
      deletedAt: null,
    },
    {
      id: "task-3",
      title: "Utility Permit",
      estimatedHours: 8, // 1 day (Non-critical, 3d float)
      startDate: new Date("2026-10-03"),
      dueDate: new Date("2026-10-04"),
      dependsOn: ["task-1"],
      projectId,
      tenantId,
      deletedAt: null,
    },
    {
      id: "task-4",
      title: "Framing",
      estimatedHours: 24, // 3 days
      startDate: new Date("2026-10-07"),
      dueDate: new Date("2026-10-10"),
      dependsOn: ["task-2", "task-3"],
      projectId,
      tenantId,
      deletedAt: null,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getProjectCPM", () => {
    it("fetches tasks strictly with tenantId and deletedAt: null scoping", async () => {
      vi.mocked(prisma.task.findMany).mockResolvedValue(mockTasks as any);

      const result = await getProjectCPM(projectId, tenantId);

      expect(prisma.task.findMany).toHaveBeenCalledWith({
        where: { projectId, tenantId, deletedAt: null },
        orderBy: { sortOrder: "asc" },
      });

      expect(result.data.totalDurationDays).toBe(9); // 2 + 4 + 3 = 9 days
      expect(result.data.criticalPathTaskIds).toEqual([
        "task-1",
        "task-2",
        "task-4",
      ]);
      expect(result.data.tasks.length).toBe(4);

      // Verify every task has explicit boolean isCritical
      for (const t of result.data.tasks) {
        expect(typeof t.isCritical).toBe("boolean");
      }
    });
  });

  describe("isTaskOnCriticalPath", () => {
    it("returns true for critical tasks and false for slack tasks", async () => {
      vi.mocked(prisma.task.findMany).mockResolvedValue(mockTasks as any);

      const isT2Critical = await isTaskOnCriticalPath(
        projectId,
        tenantId,
        "task-2",
      );
      const isT3Critical = await isTaskOnCriticalPath(
        projectId,
        tenantId,
        "task-3",
      );

      expect(isT2Critical).toBe(true);
      expect(isT3Critical).toBe(false);
    });
  });

  describe("getProjectCriticalPath", () => {
    it("extracts only critical tasks with metadata and duration", async () => {
      vi.mocked(prisma.task.findMany).mockResolvedValue(mockTasks as any);

      const result = await getProjectCriticalPath(projectId, tenantId);

      expect(result.totalDurationDays).toBe(9);
      expect(result.criticalPathTaskIds).toEqual([
        "task-1",
        "task-2",
        "task-4",
      ]);
      expect(result.criticalTasks.length).toBe(3);
      expect(result.criticalTasks.map((t) => t.taskId)).toEqual([
        "task-1",
        "task-2",
        "task-4",
      ]);
    });
  });

  describe("simulateTaskDelay", () => {
    it("calculates project slip when a critical task is delayed", async () => {
      vi.mocked(prisma.task.findMany).mockResolvedValue(mockTasks as any);

      // Delay task-2 (critical) by 5 additional days
      const simulation = await simulateTaskDelay(
        projectId,
        tenantId,
        "task-2",
        5,
      );

      expect(simulation.originalDurationDays).toBe(9);
      expect(simulation.newDurationDays).toBe(14); // 9 + 5 = 14
      expect(simulation.projectSlipDays).toBe(5);
      expect(simulation.isCriticalBefore).toBe(true);
      expect(simulation.isCriticalAfter).toBe(true);
    });

    it("absorbs delay within float for non-critical tasks without causing project slip", async () => {
      vi.mocked(prisma.task.findMany).mockResolvedValue(mockTasks as any);

      // task-3 has 3 days of float. Delaying by 2 days should cause 0 project slip.
      const simulation = await simulateTaskDelay(
        projectId,
        tenantId,
        "task-3",
        2,
      );

      expect(simulation.originalDurationDays).toBe(9);
      expect(simulation.newDurationDays).toBe(9);
      expect(simulation.projectSlipDays).toBe(0);
      expect(simulation.isCriticalBefore).toBe(false);
      expect(simulation.isCriticalAfter).toBe(false);
    });

    it("causes project slip when non-critical task delay exceeds its float", async () => {
      vi.mocked(prisma.task.findMany).mockResolvedValue(mockTasks as any);

      // task-3 has 3 days of float. Delaying by 5 days (exceeds 3d float by 2 days)
      const simulation = await simulateTaskDelay(
        projectId,
        tenantId,
        "task-3",
        5,
      );

      expect(simulation.originalDurationDays).toBe(9);
      expect(simulation.newDurationDays).toBe(11); // 2 + (1+5) + 3 = 11 days
      expect(simulation.projectSlipDays).toBe(2);
      expect(simulation.isCriticalBefore).toBe(false);
      expect(simulation.isCriticalAfter).toBe(true);
    });
  });
});
