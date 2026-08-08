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

  describe("Timeline & Critical Path", () => {
    it("should extract critical path tasks connected by dependencies", async () => {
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

      expect(result.data.criticalPath).toBeDefined();
      expect(result.data.criticalPath.length).toBeGreaterThan(0);
    });
  });
});
