/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import * as TaskService from "@/modules/tasks/services/task.service";
import * as TimelineService from "@/modules/projects/services/timeline.service";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      task: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        deleteMany: vi.fn(),
      },
      project: {
        findFirst: vi.fn(),
      },
      subcontractor: {
        findMany: vi.fn(),
      },
      notification: {
        createMany: vi.fn(),
      },
      notificationPreference: {
        findUnique: vi.fn(),
      },
    },
  };
});

describe("Task Gantt & Progress Tracking Service", () => {
  const tenantId = "tenant-1";
  const userId = "user-1";
  const projectId = "proj-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("createTask", () => {
    it("should set status to completed if progressPercent is 100 on creation", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
      } as any);
      vi.mocked(prisma.subcontractor.findMany).mockResolvedValue([] as any);
      vi.mocked(prisma.task.create).mockResolvedValue({
        id: "task-1",
        title: "Excavation",
        status: "completed",
        progressPercent: 100,
      } as any);

      const result = await TaskService.createTask({
        tenantId,
        userId,
        projectId,
        title: "Excavation",
        progressPercent: 100,
      });

      expect(result.data).toBeDefined();
      expect(prisma.task.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: "completed",
            progressPercent: 100,
          }),
        }),
      );
    });

    it("should set status to in_progress if progressPercent is > 0", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
      } as any);
      vi.mocked(prisma.subcontractor.findMany).mockResolvedValue([] as any);
      vi.mocked(prisma.task.create).mockResolvedValue({
        id: "task-2",
        title: "Framing",
        status: "in_progress",
        progressPercent: 45,
      } as any);

      const result = await TaskService.createTask({
        tenantId,
        userId,
        projectId,
        title: "Framing",
        progressPercent: 45,
      });

      expect(result.data).toBeDefined();
      expect(prisma.task.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: "in_progress",
            progressPercent: 45,
          }),
        }),
      );
    });
  });

  describe("updateTask progress transitions", () => {
    it("should auto-complete task when progress hits 100%", async () => {
      vi.mocked(prisma.task.findFirst).mockResolvedValue({
        id: "task-1",
        tenantId,
        projectId,
        status: "in_progress",
        progressPercent: 50,
      } as any);

      vi.mocked(prisma.task.update).mockResolvedValue({
        id: "task-1",
        status: "completed",
        progressPercent: 100,
      } as any);

      const result = await TaskService.updateTask("task-1", tenantId, userId, {
        progressPercent: 100,
      });

      expect(result.data).toBeDefined();
      expect(prisma.task.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "task-1" },
          data: expect.objectContaining({
            status: "completed",
            progressPercent: 100,
          }),
        }),
      );
    });

    it("should set status to in_progress when pending task gets positive progress", async () => {
      vi.mocked(prisma.task.findFirst).mockResolvedValue({
        id: "task-2",
        tenantId,
        projectId,
        status: "pending",
        progressPercent: 0,
      } as any);

      vi.mocked(prisma.task.update).mockResolvedValue({
        id: "task-2",
        status: "in_progress",
        progressPercent: 20,
      } as any);

      const result = await TaskService.updateTask("task-2", tenantId, userId, {
        progressPercent: 20,
      });

      expect(result.data).toBeDefined();
      expect(prisma.task.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "task-2" },
          data: expect.objectContaining({
            status: "in_progress",
            progressPercent: 20,
          }),
        }),
      );
    });
  });

  describe("Task Dependencies & Cycle Prevention", () => {
    it("should reject self-dependency", async () => {
      const result = await TaskService.validateTaskDependencies(
        tenantId,
        projectId,
        "task-1",
        ["task-1"],
      );

      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.error).toBe("BAD_REQUEST");
        expect(result.message).toContain("cannot depend on itself");
      }
    });

    it("should return not found when dependency task does not exist in project", async () => {
      vi.mocked(prisma.task.findMany).mockResolvedValueOnce([
        { id: "task-1" } as any,
      ]);

      const result = await TaskService.validateTaskDependencies(
        tenantId,
        projectId,
        "task-3",
        ["task-1", "task-non-existent"],
      );

      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.error).toBe("NOT_FOUND");
        expect(result.message).toContain("task-non-existent");
      }
    });

    it("should detect direct and deep cycles", async () => {
      // task-1 depends on task-2. We attempt to make task-2 depend on task-1.
      vi.mocked(prisma.task.findMany)
        .mockResolvedValueOnce([
          { id: "task-1" } as any, // existing deps check
        ])
        .mockResolvedValueOnce([
          { id: "task-1", dependsOn: ["task-2"] } as any, // project tasks for cycle check
          { id: "task-2", dependsOn: [] } as any,
        ]);

      const result = await TaskService.validateTaskDependencies(
        tenantId,
        projectId,
        "task-2",
        ["task-1"],
      );

      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.error).toBe("BAD_REQUEST");
        expect(result.message).toContain("Cyclic dependency detected");
      }
    });

    it("should allow valid acyclic dependencies and update task", async () => {
      vi.mocked(prisma.task.findFirst).mockResolvedValue({
        id: "task-2",
        projectId,
        tenantId,
      } as any);

      vi.mocked(prisma.task.findMany)
        .mockResolvedValueOnce([{ id: "task-1" } as any]) // validate existing deps
        .mockResolvedValueOnce([
          { id: "task-1", dependsOn: [] } as any,
          { id: "task-2", dependsOn: [] } as any,
        ]); // project tasks

      vi.mocked(prisma.task.update).mockResolvedValue({
        id: "task-2",
        dependsOn: ["task-1"],
      } as any);

      const result = await TaskService.updateTaskDependencies(
        "task-2",
        tenantId,
        userId,
        ["task-1"],
      );

      expect(result.data).toBeDefined();
      expect(prisma.task.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "task-2" },
          data: { dependsOn: ["task-1"] },
        }),
      );
    });
  });

  describe("Timeline & Critical Path", () => {
    it("should extract critical path tasks connected by dependencies", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as any);
      vi.mocked(prisma.task.findMany).mockResolvedValue([
        {
          id: "t1",
          title: "Foundation",
          dueDate: new Date("2026-09-01"),
          dependsOn: [],
          status: "completed",
        },
        {
          id: "t2",
          title: "Framing",
          dueDate: new Date("2026-09-15"),
          dependsOn: ["t1"],
          status: "in_progress",
        },
        {
          id: "t3",
          title: "Roofing",
          dueDate: new Date("2026-09-30"),
          dependsOn: ["t2"],
          status: "pending",
        },
      ] as any);

      const result = await TimelineService.getCriticalPath(projectId, tenantId);

      expect("data" in result && result.data).toBeTruthy();
      if ("data" in result && result.data) {
        expect(result.data.criticalPath).toBeDefined();
        expect(result.data.criticalPath.length).toBeGreaterThan(0);
      }
    });
  });

  describe("TimelineService task updates & tenant isolation", () => {
    it("should allow reopening or updating progress on already completed task and scope to tenantId", async () => {
      vi.mocked(prisma.task.updateMany).mockResolvedValue({ count: 1 });
      vi.mocked(prisma.task.findFirst).mockResolvedValue({
        id: "task-completed",
        tenantId,
        status: "in_progress",
        progressPercent: 50,
      } as any);

      const result = await TimelineService.updateTaskProgress({
        taskId: "task-completed",
        tenantId,
        progress: 50,
      });

      expect(result.data).toBeDefined();
      expect(prisma.task.updateMany).toHaveBeenCalledWith({
        where: { id: "task-completed", tenantId, deletedAt: null },
        data: {
          progressPercent: 50,
          status: "in_progress",
          completedAt: null,
        },
      });
      expect(prisma.task.findFirst).toHaveBeenCalledWith({
        where: { id: "task-completed", tenantId, deletedAt: null },
      });
    });

    it("should set status to completed and completedAt when progress is 100", async () => {
      vi.mocked(prisma.task.updateMany).mockResolvedValue({ count: 1 });
      vi.mocked(prisma.task.findFirst).mockResolvedValue({
        id: "task-100",
        tenantId,
        status: "completed",
        progressPercent: 100,
      } as any);

      const result = await TimelineService.updateTaskProgress({
        taskId: "task-100",
        tenantId,
        progress: 100,
      });

      expect(result.data).toBeDefined();
      expect(prisma.task.updateMany).toHaveBeenCalledWith({
        where: { id: "task-100", tenantId, deletedAt: null },
        data: expect.objectContaining({
          progressPercent: 100,
          status: "completed",
        }),
      });
    });

    it("should scope updateTaskDates findFirst and updateMany to tenantId", async () => {
      vi.mocked(prisma.task.findFirst)
        .mockResolvedValueOnce({
          id: "task-dates",
          startDate: new Date("2026-08-25"),
          dueDate: new Date("2026-09-20"),
        } as any)
        .mockResolvedValueOnce({
          id: "task-dates",
          tenantId,
          startDate: new Date("2026-09-01"),
          dueDate: new Date("2026-09-10"),
        } as any);
      vi.mocked(prisma.task.updateMany).mockResolvedValue({ count: 1 });

      const result = await TimelineService.updateTaskDates({
        taskId: "task-dates",
        tenantId,
        startDate: "2026-09-01",
        dueDate: "2026-09-10",
      });

      expect(result.data).toBeDefined();
      expect(prisma.task.updateMany).toHaveBeenCalledWith({
        where: { id: "task-dates", tenantId, deletedAt: null },
        data: {
          startDate: expect.any(Date),
          dueDate: expect.any(Date),
        },
      });
      expect(prisma.task.findFirst).toHaveBeenLastCalledWith({
        where: { id: "task-dates", tenantId, deletedAt: null },
      });
    });
  });

  describe("getTaskById & getProjectTasks", () => {
    it("getTaskById returns task with relations when found", async () => {
      vi.mocked(prisma.task.findFirst).mockResolvedValueOnce({
        id: "task-1",
        title: "Foundation Footings",
        status: "in_progress",
        assignee: { id: "u-1", name: "Alice", avatarUrl: null },
        subcontractor: {
          id: "s-1",
          companyName: "Concrete Co",
          trade: "Concrete",
        },
        parent: null,
        subtasks: [],
      } as any);

      const result = await TaskService.getTaskById("task-1", tenantId);
      expect("data" in result).toBe(true);
      if ("data" in result && result.data) {
        expect(result.data.id).toBe("task-1");
        expect(result.data.title).toBe("Foundation Footings");
      }
    });

    it("getTaskById returns NOT_FOUND when task is absent", async () => {
      vi.mocked(prisma.task.findFirst).mockResolvedValueOnce(null);

      const result = await TaskService.getTaskById("non-existent", tenantId);
      expect("error" in result && result.error).toBe("NOT_FOUND");
    });

    it("getProjectTasks returns NOT_FOUND when project is missing", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce(null);

      const result = await TaskService.getProjectTasks(
        "non-existent-proj",
        tenantId,
      );
      expect("error" in result && result.error).toBe("NOT_FOUND");
    });

    it("getProjectTasks returns paginated tasks and filters correctly", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce({
        id: projectId,
        tenantId,
      } as any);

      const sampleTasks = [
        { id: "t1", title: "Site Prep", status: "completed", sortOrder: 1 },
        { id: "t2", title: "Excavation", status: "in_progress", sortOrder: 2 },
      ];

      vi.mocked(prisma.task.findMany).mockResolvedValueOnce(sampleTasks as any);
      vi.mocked(prisma.task.count).mockResolvedValueOnce(2);

      const result = await TaskService.getProjectTasks(projectId, tenantId, {
        status: "in_progress",
        search: "Excavation",
        page: 1,
        limit: 10,
      });

      expect("data" in result && result.data).toBeDefined();
      if ("data" in result) {
        expect(result.data).toHaveLength(2);
        expect(result.pagination).toEqual({
          page: 1,
          limit: 10,
          total: 2,
          totalPages: 1,
        });
        expect(prisma.task.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              projectId,
              tenantId,
              status: "in_progress",
              deletedAt: null,
            }),
            skip: 0,
            take: 10,
          }),
        );
      }
    });
  });
});
