/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getProjectCPM,
  isTaskOnCriticalPath,
  getProjectCriticalPath,
  simulateTaskDelay,
  captureScheduleBaseline,
  getScheduleBaselines,
  getScheduleBaselineById,
  deleteScheduleBaseline,
  compareScheduleBaseline,
} from "@/modules/tasks/services/cpm.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      project: {
        findFirst: vi.fn(),
      },
      task: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
      },
      scheduleBaseline: {
        create: vi.fn(),
        findMany: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
      },
    },
  };
});

describe("CPM & Schedule Baseline Hardened Service (Point 2.4)", () => {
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
    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: projectId,
    } as any);
    vi.mocked(prisma.task.findFirst).mockResolvedValue({
      id: "task-1",
    } as any);
  });

  describe("getProjectCPM", () => {
    it("returns NOT_FOUND if project does not exist under tenant", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await getProjectCPM(projectId, tenantId);

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
        select: { id: true },
      });
      expect(result).toEqual({ error: "NOT_FOUND", resource: "Project" });
      expect(prisma.task.findMany).not.toHaveBeenCalled();
    });

    it("fetches tasks strictly with tenantId and deletedAt: null scoping", async () => {
      vi.mocked(prisma.task.findMany).mockResolvedValue(mockTasks as any);

      const result = await getProjectCPM(projectId, tenantId);

      expect("data" in result).toBe(true);
      if (!("data" in result)) return;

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

    it("returns false if project is not found", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const isCritical = await isTaskOnCriticalPath(
        projectId,
        tenantId,
        "task-2",
      );
      expect(isCritical).toBe(false);
    });
  });

  describe("getProjectCriticalPath", () => {
    it("returns NOT_FOUND if project does not exist under tenant", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await getProjectCriticalPath(projectId, tenantId);
      expect(result).toEqual({ error: "NOT_FOUND", resource: "Project" });
    });

    it("extracts only critical tasks with metadata and duration", async () => {
      vi.mocked(prisma.task.findMany).mockResolvedValue(mockTasks as any);

      const result = await getProjectCriticalPath(projectId, tenantId);

      expect("data" in result).toBe(true);
      if (!("data" in result)) return;

      expect(result.data.totalDurationDays).toBe(9);
      expect(result.data.criticalPathTaskIds).toEqual([
        "task-1",
        "task-2",
        "task-4",
      ]);
      expect(result.data.criticalTasks.length).toBe(3);
      expect(result.data.criticalTasks.map((t) => t.taskId)).toEqual([
        "task-1",
        "task-2",
        "task-4",
      ]);
    });
  });

  describe("simulateTaskDelay", () => {
    it("returns NOT_FOUND if project does not exist", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await simulateTaskDelay(projectId, tenantId, "task-1", 3);

      expect(result).toEqual({ error: "NOT_FOUND", resource: "Project" });
    });

    it("returns NOT_FOUND if task does not exist under project and tenant", async () => {
      vi.mocked(prisma.task.findFirst).mockResolvedValue(null);

      const result = await simulateTaskDelay(
        projectId,
        tenantId,
        "task-not-found",
        3,
      );

      expect(result).toEqual({ error: "NOT_FOUND", resource: "Task" });
    });

    it("calculates project slip when a critical task is delayed", async () => {
      vi.mocked(prisma.task.findMany).mockResolvedValue(mockTasks as any);
      vi.mocked(prisma.task.findFirst).mockResolvedValue({
        id: "task-2",
      } as any);

      const simulation = await simulateTaskDelay(
        projectId,
        tenantId,
        "task-2",
        5,
      );

      expect("data" in simulation).toBe(true);
      if (!("data" in simulation)) return;

      expect(simulation.data.originalDurationDays).toBe(9);
      expect(simulation.data.newDurationDays).toBe(14); // 9 + 5 = 14
      expect(simulation.data.projectSlipDays).toBe(5);
      expect(simulation.data.isCriticalBefore).toBe(true);
      expect(simulation.data.isCriticalAfter).toBe(true);
    });

    it("absorbs delay within float for non-critical tasks without causing project slip", async () => {
      vi.mocked(prisma.task.findMany).mockResolvedValue(mockTasks as any);
      vi.mocked(prisma.task.findFirst).mockResolvedValue({
        id: "task-3",
      } as any);

      const simulation = await simulateTaskDelay(
        projectId,
        tenantId,
        "task-3",
        2,
      );

      expect("data" in simulation).toBe(true);
      if (!("data" in simulation)) return;

      expect(simulation.data.originalDurationDays).toBe(9);
      expect(simulation.data.newDurationDays).toBe(9);
      expect(simulation.data.projectSlipDays).toBe(0);
      expect(simulation.data.isCriticalBefore).toBe(false);
      expect(simulation.data.isCriticalAfter).toBe(false);
    });

    it("causes project slip when non-critical task delay exceeds its float", async () => {
      vi.mocked(prisma.task.findMany).mockResolvedValue(mockTasks as any);
      vi.mocked(prisma.task.findFirst).mockResolvedValue({
        id: "task-3",
      } as any);

      const simulation = await simulateTaskDelay(
        projectId,
        tenantId,
        "task-3",
        5,
      );

      expect("data" in simulation).toBe(true);
      if (!("data" in simulation)) return;

      expect(simulation.data.originalDurationDays).toBe(9);
      expect(simulation.data.newDurationDays).toBe(11); // 2 + (1+5) + 3 = 11 days
      expect(simulation.data.projectSlipDays).toBe(2);
      expect(simulation.data.isCriticalBefore).toBe(false);
      expect(simulation.data.isCriticalAfter).toBe(true);
    });
  });

  describe("captureScheduleBaseline", () => {
    it("returns NOT_FOUND if project does not exist", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await captureScheduleBaseline(
        projectId,
        tenantId,
        "user-1",
        { name: "Baseline 1" },
      );

      expect(result).toEqual({ error: "NOT_FOUND", resource: "Project" });
    });

    it("captures task schedule snapshot and creates baseline record", async () => {
      vi.mocked(prisma.task.findMany).mockResolvedValue(mockTasks as any);
      const mockBaseline = {
        id: "baseline-1",
        tenantId,
        projectId,
        name: "Initial Baseline",
        description: "Initial schedule baseline",
        capturedBy: "user-1",
        snapshotData: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      };
      vi.mocked(prisma.scheduleBaseline.create).mockResolvedValue(
        mockBaseline as any,
      );

      const result = await captureScheduleBaseline(
        projectId,
        tenantId,
        "user-1",
        {
          name: "Initial Baseline",
          description: "Initial schedule baseline",
        },
      );

      expect("data" in result).toBe(true);
      if (!("data" in result)) return;

      expect(result.data.id).toBe("baseline-1");
      expect(prisma.scheduleBaseline.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId,
          projectId,
          name: "Initial Baseline",
          capturedBy: "user-1",
        }),
      });
    });
  });

  describe("getScheduleBaselines", () => {
    it("returns NOT_FOUND if project does not exist", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await getScheduleBaselines(projectId, tenantId);

      expect(result).toEqual({ error: "NOT_FOUND", resource: "Project" });
    });

    it("returns all active baselines ordered by createdAt desc", async () => {
      const mockBaselines = [
        { id: "b-1", name: "B1", projectId, tenantId, deletedAt: null },
      ];
      vi.mocked(prisma.scheduleBaseline.findMany).mockResolvedValue(
        mockBaselines as any,
      );

      const result = await getScheduleBaselines(projectId, tenantId);

      expect("data" in result).toBe(true);
      if (!("data" in result)) return;

      expect(result.data.length).toBe(1);
      expect(prisma.scheduleBaseline.findMany).toHaveBeenCalledWith({
        where: { projectId, tenantId, deletedAt: null },
        orderBy: { createdAt: "desc" },
      });
    });
  });

  describe("getScheduleBaselineById", () => {
    it("returns NOT_FOUND if project does not exist", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await getScheduleBaselineById(
        projectId,
        tenantId,
        "baseline-1",
      );

      expect(result).toEqual({ error: "NOT_FOUND", resource: "Project" });
    });

    it("returns NOT_FOUND if baseline does not exist", async () => {
      vi.mocked(prisma.scheduleBaseline.findFirst).mockResolvedValue(null);

      const result = await getScheduleBaselineById(
        projectId,
        tenantId,
        "baseline-missing",
      );

      expect(result).toEqual({
        error: "NOT_FOUND",
        resource: "Schedule baseline",
      });
    });

    it("returns baseline by ID successfully", async () => {
      const mockBaseline = {
        id: "baseline-1",
        name: "Baseline 1",
        projectId,
        tenantId,
      };
      vi.mocked(prisma.scheduleBaseline.findFirst).mockResolvedValue(
        mockBaseline as any,
      );

      const result = await getScheduleBaselineById(
        projectId,
        tenantId,
        "baseline-1",
      );

      expect("data" in result).toBe(true);
      if (!("data" in result)) return;

      expect(result.data.id).toBe("baseline-1");
    });
  });

  describe("deleteScheduleBaseline", () => {
    it("returns NOT_FOUND if project does not exist", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await deleteScheduleBaseline(
        projectId,
        tenantId,
        "baseline-1",
      );

      expect(result).toEqual({ error: "NOT_FOUND", resource: "Project" });
    });

    it("returns NOT_FOUND if baseline does not exist", async () => {
      vi.mocked(prisma.scheduleBaseline.findFirst).mockResolvedValue(null);

      const result = await deleteScheduleBaseline(
        projectId,
        tenantId,
        "baseline-missing",
      );

      expect(result).toEqual({
        error: "NOT_FOUND",
        resource: "Schedule baseline",
      });
    });

    it("soft-deletes the schedule baseline", async () => {
      vi.mocked(prisma.scheduleBaseline.findFirst).mockResolvedValue({
        id: "baseline-1",
      } as any);
      vi.mocked(prisma.scheduleBaseline.update).mockResolvedValue({} as any);

      const result = await deleteScheduleBaseline(
        projectId,
        tenantId,
        "baseline-1",
      );

      expect(result).toEqual({ success: true });
      expect(prisma.scheduleBaseline.update).toHaveBeenCalledWith({
        where: { id: "baseline-1" },
        data: { deletedAt: expect.any(Date) },
      });
    });
  });

  describe("compareScheduleBaseline", () => {
    it("returns NOT_FOUND if project does not exist", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await compareScheduleBaseline(
        projectId,
        tenantId,
        "baseline-1",
      );

      expect(result).toEqual({ error: "NOT_FOUND", resource: "Project" });
    });

    it("returns NOT_FOUND if baseline does not exist", async () => {
      vi.mocked(prisma.scheduleBaseline.findFirst).mockResolvedValue(null);

      const result = await compareScheduleBaseline(
        projectId,
        tenantId,
        "baseline-missing",
      );

      expect(result).toEqual({
        error: "NOT_FOUND",
        resource: "Schedule baseline",
      });
    });

    it("computes variance diff against current task schedule", async () => {
      const mockBaseline = {
        id: "baseline-1",
        name: "Kickoff Baseline",
        createdAt: new Date("2026-10-01"),
        snapshotData: [
          {
            taskId: "task-1",
            title: "Excavation",
            startDate: "2026-10-01T00:00:00.000Z",
            dueDate: "2026-10-03T00:00:00.000Z",
          },
        ],
      };
      vi.mocked(prisma.scheduleBaseline.findFirst).mockResolvedValue(
        mockBaseline as any,
      );
      vi.mocked(prisma.task.findMany).mockResolvedValue([
        {
          id: "task-1",
          title: "Excavation",
          startDate: new Date("2026-10-02T00:00:00.000Z"), // +1 day delay
          dueDate: new Date("2026-10-05T00:00:00.000Z"), // +2 days delay
        },
      ] as any);

      const result = await compareScheduleBaseline(
        projectId,
        tenantId,
        "baseline-1",
      );

      expect("data" in result).toBe(true);
      if (!("data" in result)) return;

      expect(result.data.baselineId).toBe("baseline-1");
      expect(result.data.totalTasks).toBe(1);
      expect(result.data.delayedTasksCount).toBe(1);
      const [firstVariance] = result.data.taskVariances;
      expect(firstVariance).toBeDefined();
      expect(firstVariance?.status).toBe("delayed");
      expect(firstVariance?.startVarianceDays).toBe(1);
      expect(firstVariance?.finishVarianceDays).toBe(2);
    });
  });
});
