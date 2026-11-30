import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getTimelineData,
  updateTaskDates,
  updateTaskDependencies,
  getCriticalPath,
  getOverdueTasks,
} from "@/modules/projects/services/timeline.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
    },
    task: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

describe("Timeline Service", () => {
  const tenantId = "tenant-tl-1";
  const projectId = "proj-tl-1";
  const taskId = "task-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getTimelineData", () => {
    it("returns NOT_FOUND when project does not exist or is soft-deleted", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await getTimelineData(projectId, tenantId);

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
        select: { id: true, name: true, startDate: true, estimatedEnd: true },
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("paginates tasks with deletedAt: null and returns timeline meta", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        name: "Bridge",
        startDate: new Date("2026-01-01"),
        estimatedEnd: new Date("2026-06-01"),
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);
      vi.mocked(prisma.task.findMany).mockResolvedValue([
        {
          id: taskId,
          parentId: null,
          title: "Excavate",
          status: "in_progress",
          startDate: new Date("2026-01-05"),
          dueDate: new Date("2026-01-20"),
          progressPercent: 40,
          dependsOn: [],
          color: null,
          assignee: null,
          subcontractor: null,
          subtasks: [],
        },
      ] as unknown as Awaited<ReturnType<typeof prisma.task.findMany>>);
      vi.mocked(prisma.task.count).mockResolvedValue(42);

      const result = await getTimelineData(projectId, tenantId, {
        page: 2,
        limit: 10,
      });

      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { projectId, tenantId, deletedAt: null },
          skip: 10,
          take: 10,
        }),
      );
      expect("data" in result && result.data?.meta).toEqual({
        page: 2,
        limit: 10,
        total: 42,
        totalPages: 5,
      });
    });

    it("enriches timeline gantt tasks with CPM critical and float metrics", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        name: "Skyscraper",
        startDate: new Date("2026-01-01"),
        estimatedEnd: new Date("2026-12-31"),
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);

      vi.mocked(prisma.task.findMany).mockResolvedValue([
        {
          id: "t1",
          parentId: null,
          title: "Excavation",
          status: "in_progress",
          startDate: new Date("2026-01-01"),
          dueDate: new Date("2026-01-10"),
          estimatedHours: 80,
          progressPercent: 50,
          dependsOn: [],
          color: null,
          assignee: { id: "u1", name: "Bob" },
          subcontractor: null,
          subtasks: [],
        },
      ] as unknown as Awaited<ReturnType<typeof prisma.task.findMany>>);
      vi.mocked(prisma.task.count).mockResolvedValue(1);

      const result = await getTimelineData(projectId, tenantId);

      expect("data" in result).toBe(true);
      if ("data" in result && result.data) {
        expect(result.data.tasks).toHaveLength(1);
        expect(result.data.tasks[0]?.isCritical).toBe(true);
        expect(result.data.tasks[0]?.totalFloatDays).toBe(0);
        expect(result.data.summary.critical).toBe(1);
      }
    });
  });

  describe("updateTaskDates", () => {
    it("rejects dueDate earlier than existing startDate", async () => {
      vi.mocked(prisma.task.findFirst).mockResolvedValue({
        id: taskId,
        startDate: new Date("2026-05-10"),
        dueDate: new Date("2026-05-20"),
      } as unknown as Awaited<ReturnType<typeof prisma.task.findFirst>>);

      const result = await updateTaskDates({
        taskId,
        tenantId,
        dueDate: "2026-05-01",
      });

      expect(result).toEqual({
        error: "INVALID_INPUT",
        message: "Due date cannot be earlier than start date",
      });
      expect(prisma.task.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("updateTaskDependencies", () => {
    it("rejects cross-project or soft-deleted dependency IDs", async () => {
      vi.mocked(prisma.task.findFirst).mockResolvedValue({
        id: taskId,
        projectId,
      } as unknown as Awaited<ReturnType<typeof prisma.task.findFirst>>);
      vi.mocked(prisma.task.findMany).mockResolvedValue([]);

      const result = await updateTaskDependencies({
        taskId,
        tenantId,
        dependsOn: ["other-proj-task", "other-proj-task"],
      });

      expect(prisma.task.findMany).toHaveBeenCalledWith({
        where: {
          id: { in: ["other-proj-task"] },
          projectId,
          tenantId,
          deletedAt: null,
        },
        select: { id: true },
      });
      expect(result).toEqual({ error: "INVALID_DEPENDENCIES" });
      expect(prisma.task.updateMany).not.toHaveBeenCalled();
    });

    it("rejects multi-hop transitive dependency cycles", async () => {
      vi.mocked(prisma.task.findFirst).mockResolvedValue({
        id: "task-a",
        projectId,
      } as unknown as Awaited<ReturnType<typeof prisma.task.findFirst>>);
      vi.mocked(prisma.task.findMany)
        .mockResolvedValueOnce([{ id: "task-b" }] as unknown as Awaited<
          ReturnType<typeof prisma.task.findMany>
        >)
        .mockResolvedValueOnce([
          { id: "task-a", dependsOn: [] },
          { id: "task-b", dependsOn: ["task-c"] },
          { id: "task-c", dependsOn: ["task-a"] },
        ] as unknown as Awaited<ReturnType<typeof prisma.task.findMany>>);

      const result = await updateTaskDependencies({
        taskId: "task-a",
        tenantId,
        dependsOn: ["task-b"],
      });

      expect(result).toEqual({
        error: "CIRCULAR_DEPENDENCY",
        message: "Dependency assignment creates a cycle",
      });
      expect(prisma.task.updateMany).not.toHaveBeenCalled();
    });

    it("deduplicates dependency IDs and saves cleanly when acyclic", async () => {
      vi.mocked(prisma.task.findFirst)
        .mockResolvedValueOnce({
          id: "task-b",
          projectId,
        } as unknown as Awaited<ReturnType<typeof prisma.task.findFirst>>)
        .mockResolvedValueOnce({
          id: "task-b",
          dependsOn: ["task-a"],
        } as unknown as Awaited<ReturnType<typeof prisma.task.findFirst>>);
      vi.mocked(prisma.task.findMany)
        .mockResolvedValueOnce([{ id: "task-a" }] as unknown as Awaited<
          ReturnType<typeof prisma.task.findMany>
        >)
        .mockResolvedValueOnce([
          { id: "task-a", dependsOn: [] },
          { id: "task-b", dependsOn: [] },
        ] as unknown as Awaited<ReturnType<typeof prisma.task.findMany>>);
      vi.mocked(prisma.task.updateMany).mockResolvedValue({ count: 1 });

      const result = await updateTaskDependencies({
        taskId: "task-b",
        tenantId,
        dependsOn: ["task-a", "task-a"],
      });

      expect(prisma.task.updateMany).toHaveBeenCalledWith({
        where: { id: "task-b", tenantId, deletedAt: null },
        data: { dependsOn: ["task-a"] },
      });
      expect(result).toEqual({
        data: { id: "task-b", dependsOn: ["task-a"] },
      });
    });
  });

  describe("getCriticalPath & getOverdueTasks", () => {
    it("returns NOT_FOUND when project does not exist or is soft-deleted", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      expect(await getCriticalPath(projectId, tenantId)).toEqual({
        error: "NOT_FOUND",
      });
      expect(await getOverdueTasks(projectId, tenantId)).toEqual({
        error: "NOT_FOUND",
      });
    });

    it("queries overdue tasks with deletedAt: null", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);
      vi.mocked(prisma.task.findMany).mockResolvedValue([]);

      const result = await getOverdueTasks(projectId, tenantId);

      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId,
            tenantId,
            deletedAt: null,
            status: { not: "completed" },
          }),
        }),
      );
      expect(result).toEqual({ data: [] });
    });

    it("calculates real CPM critical path and topological metrics on project tasks", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
        deletedAt: null,
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);

      const projectTasks = [
        {
          id: "t1",
          title: "Demolition",
          startDate: new Date("2026-05-01"),
          dueDate: new Date("2026-05-03"),
          estimatedHours: 16, // 2 days
          dependsOn: [],
          status: "completed",
          sortOrder: 1,
        },
        {
          id: "t2-crit",
          title: "Structural Piling",
          startDate: new Date("2026-05-03"),
          dueDate: new Date("2026-05-08"),
          estimatedHours: 40, // 5 days (Critical)
          dependsOn: ["t1"],
          status: "in_progress",
          sortOrder: 2,
        },
        {
          id: "t2-parallel",
          title: "Site Signage",
          startDate: new Date("2026-05-03"),
          dueDate: new Date("2026-05-04"),
          estimatedHours: 8, // 1 day (Float = 4 days)
          dependsOn: ["t1"],
          status: "in_progress",
          sortOrder: 3,
        },
        {
          id: "t3",
          title: "Pour Slab",
          startDate: new Date("2026-05-08"),
          dueDate: new Date("2026-05-10"),
          estimatedHours: 16, // 2 days
          dependsOn: ["t2-crit", "t2-parallel"],
          status: "pending",
          sortOrder: 4,
        },
      ];

      vi.mocked(prisma.task.findMany).mockResolvedValue(
        projectTasks as unknown as Awaited<
          ReturnType<typeof prisma.task.findMany>
        >,
      );

      const result = await getCriticalPath(projectId, tenantId);

      expect(prisma.task.findMany).toHaveBeenCalledWith({
        where: {
          projectId,
          tenantId,
          deletedAt: null,
        },
        select: {
          id: true,
          title: true,
          startDate: true,
          dueDate: true,
          estimatedHours: true,
          dependsOn: true,
          status: true,
          sortOrder: true,
        },
        orderBy: [
          { sortOrder: "asc" },
          { startDate: "asc" },
          { dueDate: "asc" },
        ],
      });

      expect("data" in result).toBe(true);
      if ("data" in result && result.data) {
        expect(result.data.totalDurationDays).toBe(9); // 2 + 5 + 2 = 9
        expect(result.data.criticalPathTaskIds).toEqual([
          "t1",
          "t2-crit",
          "t3",
        ]);
        expect(result.data.hasCycle).toBe(false);

        // Critical path array should contain only the critical tasks
        expect(result.data.criticalPath).toHaveLength(3);
        const criticalIds = result.data.criticalPath.map((t) => t.id);
        expect(criticalIds).toEqual(["t1", "t2-crit", "t3"]);
        expect(criticalIds).not.toContain("t2-parallel");

        // Verify topological order and CPM properties
        expect(result.data.criticalPath[0]?.earlyStartDays).toBe(0);
        expect(result.data.criticalPath[0]?.earlyFinishDays).toBe(2);
        expect(result.data.criticalPath[1]?.earlyStartDays).toBe(2);
        expect(result.data.criticalPath[1]?.earlyFinishDays).toBe(7);
        expect(result.data.criticalPath[2]?.earlyStartDays).toBe(7);
        expect(result.data.criticalPath[2]?.earlyFinishDays).toBe(9);
      }
    });

    it("respects includeCompleted: false by filtering finished tasks from output", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
        deletedAt: null,
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);

      const projectTasks = [
        {
          id: "t1",
          title: "Demolition",
          estimatedHours: 16,
          dependsOn: [],
          status: "completed",
          sortOrder: 1,
        },
        {
          id: "t2",
          title: "Foundation",
          estimatedHours: 24,
          dependsOn: ["t1"],
          status: "in_progress",
          sortOrder: 2,
        },
      ];

      vi.mocked(prisma.task.findMany).mockResolvedValue(
        projectTasks as unknown as Awaited<
          ReturnType<typeof prisma.task.findMany>
        >,
      );

      const result = await getCriticalPath(projectId, tenantId, {
        includeCompleted: false,
      });

      expect("data" in result).toBe(true);
      if ("data" in result && result.data) {
        // t1 is completed, so only t2 should be returned in criticalPath
        expect(result.data.criticalPath).toHaveLength(1);
        expect(result.data.criticalPath[0]?.id).toBe("t2");
        expect(result.data.criticalPathTaskIds).toEqual(["t2"]);
      }
    });

    it("handles project with no tasks gracefully", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
        deletedAt: null,
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);
      vi.mocked(prisma.task.findMany).mockResolvedValue([]);

      const result = await getCriticalPath(projectId, tenantId);

      expect(result).toEqual({
        data: {
          criticalPath: [],
          criticalPathTaskIds: [],
          totalDurationDays: 0,
          projectStartDate: null,
          projectFinishDate: null,
          hasCycle: false,
        },
      });
    });
  });
});
