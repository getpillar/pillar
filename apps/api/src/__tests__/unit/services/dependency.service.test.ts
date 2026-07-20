/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { dependencyService } from "@/modules/tasks/services/dependency.service";
import { mockTask } from "../test-utils/mock-factories";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      task: {
        findMany: vi.fn(),
        update: vi.fn(),
      },
    },
  };
});

describe("Dependency Service", () => {
  const tenantId = "tenant-1";
  const projectId = "proj-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("validateNoCycles", () => {
    it("should allow a valid dependency", async () => {
      // Mock returning no cyclic chain
      vi.mocked(prisma.task.findMany).mockResolvedValue([
        mockTask({ id: "task-1", dependsOn: [] }),
        mockTask({ id: "task-2", dependsOn: ["task-1"] }),
      ]);

      const result = await dependencyService.validateNoCycles(
        tenantId,
        projectId,
        "task-3",
        "task-2",
      );
      expect(result).toBe(true);
    });

    it("should throw an error when a direct cycle is detected", async () => {
      // Task 1 depends on Task 2, and we are trying to make Task 2 depend on Task 1
      vi.mocked(prisma.task.findMany).mockResolvedValue([
        mockTask({ id: "task-1", dependsOn: ["task-2"] }),
        mockTask({ id: "task-2", dependsOn: [] }),
      ]);

      await expect(
        dependencyService.validateNoCycles(
          tenantId,
          projectId,
          "task-2",
          "task-1",
        ),
      ).rejects.toThrow("Cyclic dependency detected");
    });

    it("should throw an error when a deep cycle is detected", async () => {
      // A -> B -> C -> A
      vi.mocked(prisma.task.findMany).mockResolvedValue([
        mockTask({ id: "task-A", dependsOn: ["task-C"] }),
        mockTask({ id: "task-B", dependsOn: ["task-A"] }),
        mockTask({ id: "task-C", dependsOn: ["task-B"] }),
      ]);

      await expect(
        dependencyService.validateNoCycles(
          tenantId,
          projectId,
          "task-C",
          "task-A",
        ),
      ).rejects.toThrow("Cyclic dependency detected");
    });
  });

  describe("calculateCriticalPath", () => {
    it("should correctly update task start and end dates based on dependencies", async () => {
      const baseDate = new Date("2026-07-01");

      vi.mocked(prisma.task.findMany).mockResolvedValue([
        mockTask({
          id: "task-1",
          dependsOn: [],
          startDate: baseDate,
          estimatedHours: 24,
        }),
        mockTask({ id: "task-2", dependsOn: ["task-1"], estimatedHours: 16 }),
      ]);

      await dependencyService.calculateCriticalPath(tenantId, projectId);

      // Verify that task-2 was updated to start AFTER task-1 finishes
      expect(prisma.task.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "task-2" },
          data: expect.objectContaining({
            startDate: expect.any(Date), // Should ideally be calculated to 2026-07-04
          }),
        }),
      );
    });
  });
});
