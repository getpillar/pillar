/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { taskRoutes } from "@/modules/tasks/routes/task.routes.js";
import * as TaskService from "@/modules/tasks/services/task.service.js";
import * as CpmService from "@/modules/tasks/services/cpm.service.js";

// Mock Task Service
vi.mock("@/modules/tasks/services/task.service.js", () => ({
  getProjectTasks: vi.fn(),
  getTaskById: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  updateTaskDependencies: vi.fn(),
  deleteTask: vi.fn(),
  completeTask: vi.fn(),
  bulkCreateTasks: vi.fn(),
}));

// Mock CPM & Baselines Service
vi.mock("@/modules/tasks/services/cpm.service.js", () => ({
  getProjectCPM: vi.fn(),
  getProjectCriticalPath: vi.fn(),
  simulateTaskDelay: vi.fn(),
  getScheduleBaselines: vi.fn(),
  captureScheduleBaseline: vi.fn(),
  getScheduleBaselineById: vi.fn(),
  compareScheduleBaseline: vi.fn(),
  deleteScheduleBaseline: vi.fn(),
}));

describe("Task & CPM Routes Unit Test Suite (/tasks)", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";
  const mockTaskId = "44444444-4444-4444-4444-444444444444";
  const mockBaselineId = "55555555-5555-5555-5555-555555555555";
  const mockDependencyId = "66666666-6666-6666-6666-666666666666";

  let app: any;
  let currentRole: Role | undefined;
  let hasTenant: boolean;
  let hasUser: boolean;

  const validCreatePayload = {
    projectId: mockProjectId,
    title: "Install Foundations",
    description: "Pour concrete foundations for Section A",
    priority: "high",
    status: "pending",
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;
    hasTenant = true;
    hasUser = true;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = hasTenant ? mockTenantId : undefined;
      req.userId = hasUser ? mockUserId : undefined;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(taskRoutes, { prefix: "/tasks" });
    await app.ready();
  });

  // ==========================================
  // 1. Authentication & Tenant Scoping Guards
  // ==========================================

  describe("Authentication & Tenant Scoping Guards", () => {
    it("returns 400 when tenant context is missing", async () => {
      hasTenant = false;
      const res = await app.inject({
        method: "GET",
        url: `/tasks/projects/${mockProjectId}`,
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
    });

    it("returns 401 when user context is missing", async () => {
      hasUser = false;
      const res = await app.inject({
        method: "GET",
        url: `/tasks/projects/${mockProjectId}`,
      });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe("UNAUTHORIZED");
    });
  });

  // ==========================================
  // 2. CPM Analysis & Delay Simulation
  // ==========================================

  describe("CPM Analysis & Delay Simulation", () => {
    it("GET /tasks/projects/:projectId/cpm returns 200 with CPM analysis", async () => {
      const mockCpm = {
        totalDurationDays: 45,
        criticalPathTaskIds: [mockTaskId],
        tasks: [
          {
            id: mockTaskId,
            title: "Foundation",
            earlyStart: "2026-03-01",
            earlyFinish: "2026-03-15",
            totalFloat: 0,
            isCritical: true,
          },
        ],
      };

      vi.mocked(CpmService.getProjectCPM).mockResolvedValueOnce({
        data: mockCpm as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/tasks/projects/${mockProjectId}/cpm`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: mockCpm });
      expect(CpmService.getProjectCPM).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
      );
    });

    it("GET /tasks/projects/:projectId/cpm returns 404 when project is not found", async () => {
      vi.mocked(CpmService.getProjectCPM).mockResolvedValueOnce({
        error: "NOT_FOUND",
        resource: "Project",
      });

      const res = await app.inject({
        method: "GET",
        url: `/tasks/projects/${mockProjectId}/cpm`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("GET /tasks/projects/:projectId/critical-path returns 200 with critical tasks", async () => {
      const mockCritical = {
        totalDurationDays: 30,
        projectStartDate: "2026-03-01",
        projectFinishDate: "2026-03-31",
        criticalTasks: [
          {
            id: mockTaskId,
            title: "Foundation",
            isCritical: true,
          },
        ],
      };

      vi.mocked(CpmService.getProjectCriticalPath).mockResolvedValueOnce({
        data: mockCritical as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/tasks/projects/${mockProjectId}/critical-path`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: mockCritical });
    });

    it("POST /tasks/projects/:projectId/tasks/:taskId/simulate-delay returns 200 with simulation results", async () => {
      const mockSimulation = {
        originalDurationDays: 45,
        newDurationDays: 52,
        slippageDays: 7,
        delayedTaskId: mockTaskId,
        taskChanges: [],
      };

      vi.mocked(CpmService.simulateTaskDelay).mockResolvedValueOnce({
        data: mockSimulation as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/tasks/projects/${mockProjectId}/tasks/${mockTaskId}/simulate-delay`,
        payload: { additionalDays: 7 },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: mockSimulation });
      expect(CpmService.simulateTaskDelay).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        mockTaskId,
        7,
      );
    });

    it("POST /tasks/projects/:projectId/tasks/:taskId/simulate-delay returns 400 for negative additionalDays", async () => {
      const res = await app.inject({
        method: "POST",
        url: `/tasks/projects/${mockProjectId}/tasks/${mockTaskId}/simulate-delay`,
        payload: { additionalDays: -5 },
      });

      expect(res.statusCode).toBe(400);
    });
  });

  // ==========================================
  // 3. Schedule Baselines
  // ==========================================

  describe("Schedule Baselines", () => {
    it("GET /tasks/projects/:projectId/baselines returns 200 with baseline list", async () => {
      const mockBaselines = [
        {
          id: mockBaselineId,
          projectId: mockProjectId,
          name: "Initial Target Schedule",
          createdAt: new Date().toISOString(),
        },
      ];

      vi.mocked(CpmService.getScheduleBaselines).mockResolvedValueOnce({
        data: mockBaselines as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/tasks/projects/${mockProjectId}/baselines`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: mockBaselines });
    });

    it("POST /tasks/projects/:projectId/baselines creates baseline and returns 201 for Manager", async () => {
      currentRole = Role.Manager;
      const createdBaseline = {
        id: mockBaselineId,
        projectId: mockProjectId,
        name: "Q1 Approved Baseline",
        description: "Board approved schedule",
      };

      vi.mocked(CpmService.captureScheduleBaseline).mockResolvedValueOnce({
        data: createdBaseline as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/tasks/projects/${mockProjectId}/baselines`,
        payload: {
          name: "Q1 Approved Baseline",
          description: "Board approved schedule",
        },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json()).toEqual({ success: true, data: createdBaseline });
      expect(CpmService.captureScheduleBaseline).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        mockUserId,
        expect.objectContaining({ name: "Q1 Approved Baseline" }),
      );
    });

    it("POST /tasks/projects/:projectId/baselines returns 403 Forbidden for Member", async () => {
      currentRole = Role.Member;
      const res = await app.inject({
        method: "POST",
        url: `/tasks/projects/${mockProjectId}/baselines`,
        payload: { name: "Unauthorized Baseline" },
      });

      expect(res.statusCode).toBe(403);
    });

    it("GET /tasks/projects/:projectId/baselines/:baselineId returns 200 with baseline detail", async () => {
      const mockBaseline = {
        id: mockBaselineId,
        projectId: mockProjectId,
        name: "Baseline Detail",
        tasks: [],
      };

      vi.mocked(CpmService.getScheduleBaselineById).mockResolvedValueOnce({
        data: mockBaseline as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/tasks/projects/${mockProjectId}/baselines/${mockBaselineId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: mockBaseline });
    });

    it("GET /tasks/projects/:projectId/baselines/:baselineId/compare returns 200 with variance", async () => {
      const mockComparison = {
        baselineId: mockBaselineId,
        baselineName: "Baseline 1",
        totalTasksCompared: 5,
        delayedTasksCount: 1,
        acceleratedTasksCount: 0,
        onScheduleTasksCount: 4,
        varianceByTask: [],
      };

      vi.mocked(CpmService.compareScheduleBaseline).mockResolvedValueOnce({
        data: mockComparison as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/tasks/projects/${mockProjectId}/baselines/${mockBaselineId}/compare`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: mockComparison });
    });

    it("DELETE /tasks/projects/:projectId/baselines/:baselineId returns 204 for Admin", async () => {
      currentRole = Role.Admin;
      vi.mocked(CpmService.deleteScheduleBaseline).mockResolvedValueOnce({
        success: true,
      });

      const res = await app.inject({
        method: "DELETE",
        url: `/tasks/projects/${mockProjectId}/baselines/${mockBaselineId}`,
      });

      expect(res.statusCode).toBe(204);
    });

    it("DELETE /tasks/projects/:projectId/baselines/:baselineId returns 403 for Manager", async () => {
      currentRole = Role.Manager;
      const res = await app.inject({
        method: "DELETE",
        url: `/tasks/projects/${mockProjectId}/baselines/${mockBaselineId}`,
      });

      expect(res.statusCode).toBe(403);
    });
  });

  // ==========================================
  // 4. GET /tasks/projects/:projectId (List & Pagination)
  // ==========================================

  describe("GET /tasks/projects/:projectId", () => {
    it("returns 200 with list of tasks and pagination headers", async () => {
      const mockResult = {
        data: [
          {
            id: mockTaskId,
            title: "Task 1",
            status: "pending",
            priority: "high",
          },
        ],
        pagination: { page: 1, limit: 25, total: 1, totalPages: 1 },
      };

      vi.mocked(TaskService.getProjectTasks).mockResolvedValueOnce(
        mockResult as any,
      );

      const res = await app.inject({
        method: "GET",
        url: `/tasks/projects/${mockProjectId}?status=pending&priority=high&page=1&limit=25`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: mockResult.data });
      expect(res.headers["x-total-count"]).toBe("1");
      expect(res.headers["x-page"]).toBe("1");
      expect(res.headers["x-limit"]).toBe("25");
      expect(res.headers["x-total-pages"]).toBe("1");
      expect(TaskService.getProjectTasks).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        expect.objectContaining({
          status: "pending",
          priority: "high",
          page: 1,
          limit: 25,
        }),
      );
    });

    it("returns 400 Bad Request on invalid project UUID", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/tasks/projects/not-a-valid-uuid",
      });
      expect(res.statusCode).toBe(400);
    });

    it("returns 404 when project does not exist", async () => {
      vi.mocked(TaskService.getProjectTasks).mockResolvedValueOnce({
        error: "NOT_FOUND",
        resource: "Project",
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/tasks/projects/${mockProjectId}`,
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ==========================================
  // 5. POST /tasks (Create Task)
  // ==========================================

  describe("POST /tasks", () => {
    it("creates task and returns 201 for Member", async () => {
      currentRole = Role.Member;
      const created = {
        id: mockTaskId,
        ...validCreatePayload,
      };

      vi.mocked(TaskService.createTask).mockResolvedValueOnce({
        data: created as any,
      });

      const res = await app.inject({
        method: "POST",
        url: "/tasks",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(201);
      expect(res.json()).toEqual({ success: true, data: created });
      expect(TaskService.createTask).toHaveBeenCalledWith(
        expect.objectContaining({
          ...validCreatePayload,
          tenantId: mockTenantId,
          userId: mockUserId,
        }),
      );
    });

    it("accepts 'todo' as status and canonicalizes to 'pending'", async () => {
      const payloadWithTodo = {
        ...validCreatePayload,
        status: "todo",
      };

      vi.mocked(TaskService.createTask).mockResolvedValueOnce({
        data: {
          id: mockTaskId,
          ...validCreatePayload,
          status: "pending",
        } as any,
      });

      const res = await app.inject({
        method: "POST",
        url: "/tasks",
        payload: payloadWithTodo,
      });

      expect(res.statusCode).toBe(201);
      expect(TaskService.createTask).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "pending",
        }),
      );
    });

    it("returns 403 Forbidden for Viewer role", async () => {
      currentRole = Role.Viewer;
      const res = await app.inject({
        method: "POST",
        url: "/tasks",
        payload: validCreatePayload,
      });
      expect(res.statusCode).toBe(403);
    });

    it("returns 400 Bad Request when required title is missing", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/tasks",
        payload: { projectId: mockProjectId },
      });
      expect(res.statusCode).toBe(400);
    });

    it("returns 400 Bad Request on invalid priority enum", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/tasks",
        payload: { ...validCreatePayload, priority: "super-critical" },
      });
      expect(res.statusCode).toBe(400);
    });

    it("returns 400 Bad Request with CYCLIC_DEPENDENCY when cycle is detected", async () => {
      vi.mocked(TaskService.createTask).mockResolvedValueOnce({
        error: "BAD_REQUEST",
        message: "Circular dependency detected",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: "/tasks",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("CYCLIC_DEPENDENCY");
    });

    it("returns 404 when project does not exist", async () => {
      vi.mocked(TaskService.createTask).mockResolvedValueOnce({
        error: "NOT_FOUND",
        resource: "Project",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: "/tasks",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });
  });

  // ==========================================
  // 6. POST /tasks/bulk-import (Bulk Import)
  // ==========================================

  describe("POST /tasks/bulk-import", () => {
    it("returns 201 with count of imported tasks", async () => {
      vi.mocked(TaskService.bulkCreateTasks).mockResolvedValueOnce({
        count: 2,
      });

      const res = await app.inject({
        method: "POST",
        url: "/tasks/bulk-import",
        payload: [
          { projectId: mockProjectId, title: "Task A", priority: "low" },
          { projectId: mockProjectId, title: "Task B", priority: "medium" },
        ],
      });

      expect(res.statusCode).toBe(201);
      expect(res.json()).toEqual({ success: true, data: { count: 2 } });
    });

    it("returns 400 Bad Request for empty array", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/tasks/bulk-import",
        payload: [],
      });

      expect(res.statusCode).toBe(400);
    });
  });

  // ==========================================
  // 7. GET /tasks/:id (Single Task Detail)
  // ==========================================

  describe("GET /tasks/:id", () => {
    it("returns 200 with full task details", async () => {
      const mockTask = {
        id: mockTaskId,
        title: "Install Foundations",
        status: "pending",
        assignee: { id: mockUserId, name: "Alice" },
      };

      vi.mocked(TaskService.getTaskById).mockResolvedValueOnce({
        data: mockTask as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/tasks/${mockTaskId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: mockTask });
      expect(TaskService.getTaskById).toHaveBeenCalledWith(
        mockTaskId,
        mockTenantId,
      );
    });

    it("returns 404 when task is not found", async () => {
      vi.mocked(TaskService.getTaskById).mockResolvedValueOnce({
        error: "NOT_FOUND",
        resource: "Task",
      });

      const res = await app.inject({
        method: "GET",
        url: `/tasks/${mockTaskId}`,
      });

      expect(res.statusCode).toBe(404);
    });

    it("returns 400 Bad Request on invalid task UUID", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/tasks/invalid-uuid",
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ==========================================
  // 8. PATCH /tasks/:id (Update Task)
  // ==========================================

  describe("PATCH /tasks/:id", () => {
    it("updates task and returns 200 for Manager", async () => {
      currentRole = Role.Manager;
      const updated = {
        id: mockTaskId,
        title: "Updated Title",
        priority: "urgent",
      };

      vi.mocked(TaskService.updateTask).mockResolvedValueOnce({
        data: updated as any,
      });

      const res = await app.inject({
        method: "PATCH",
        url: `/tasks/${mockTaskId}`,
        payload: { title: "Updated Title", priority: "urgent" },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: updated });
    });

    it("returns 404 when task to update is not found", async () => {
      vi.mocked(TaskService.updateTask).mockResolvedValueOnce({
        error: "NOT_FOUND",
        resource: "Task",
      });

      const res = await app.inject({
        method: "PATCH",
        url: `/tasks/${mockTaskId}`,
        payload: { title: "Updated Title" },
      });

      expect(res.statusCode).toBe(404);
    });

    it("returns 400 CYCLIC_DEPENDENCY when cyclic dependency occurs on update", async () => {
      vi.mocked(TaskService.updateTask).mockResolvedValueOnce({
        error: "BAD_REQUEST",
        message: "Circular dependency detected between tasks",
      } as any);

      const res = await app.inject({
        method: "PATCH",
        url: `/tasks/${mockTaskId}`,
        payload: { dependsOn: [mockDependencyId] },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("CYCLIC_DEPENDENCY");
    });
  });

  // ==========================================
  // 9. PATCH /tasks/:id/progress (Progress Percentage)
  // ==========================================

  describe("PATCH /tasks/:id/progress", () => {
    it("updates progress and returns 200", async () => {
      const updated = {
        id: mockTaskId,
        progressPercent: 75,
      };

      vi.mocked(TaskService.updateTask).mockResolvedValueOnce({
        data: updated as any,
      });

      const res = await app.inject({
        method: "PATCH",
        url: `/tasks/${mockTaskId}/progress`,
        payload: { progressPercent: 75 },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: updated });
    });

    it("returns 400 when progressPercent > 100", async () => {
      const res = await app.inject({
        method: "PATCH",
        url: `/tasks/${mockTaskId}/progress`,
        payload: { progressPercent: 120 },
      });

      expect(res.statusCode).toBe(400);
    });

    it("returns 400 when progressPercent < 0", async () => {
      const res = await app.inject({
        method: "PATCH",
        url: `/tasks/${mockTaskId}/progress`,
        payload: { progressPercent: -10 },
      });

      expect(res.statusCode).toBe(400);
    });
  });

  // ==========================================
  // 10. PATCH /tasks/:id/dependencies (Dependency Management)
  // ==========================================

  describe("PATCH /tasks/:id/dependencies", () => {
    it("updates dependencies and returns 200", async () => {
      const updated = {
        id: mockTaskId,
        dependsOn: [mockDependencyId],
      };

      vi.mocked(TaskService.updateTaskDependencies).mockResolvedValueOnce({
        data: updated as any,
      });

      const res = await app.inject({
        method: "PATCH",
        url: `/tasks/${mockTaskId}/dependencies`,
        payload: { dependsOn: [mockDependencyId] },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: updated });
      expect(TaskService.updateTaskDependencies).toHaveBeenCalledWith(
        mockTaskId,
        mockTenantId,
        mockUserId,
        [mockDependencyId],
      );
    });

    it("returns 400 CYCLIC_DEPENDENCY when cycle is detected", async () => {
      vi.mocked(TaskService.updateTaskDependencies).mockResolvedValueOnce({
        error: "BAD_REQUEST",
        message:
          "Circular dependency detected: task cannot depend on its successor",
      } as any);

      const res = await app.inject({
        method: "PATCH",
        url: `/tasks/${mockTaskId}/dependencies`,
        payload: { dependsOn: [mockDependencyId] },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("CYCLIC_DEPENDENCY");
    });

    it("returns 404 when target task not found", async () => {
      vi.mocked(TaskService.updateTaskDependencies).mockResolvedValueOnce({
        error: "NOT_FOUND",
        resource: "Task",
      });

      const res = await app.inject({
        method: "PATCH",
        url: `/tasks/${mockTaskId}/dependencies`,
        payload: { dependsOn: [mockDependencyId] },
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ==========================================
  // 11. DELETE /tasks/:id (Delete Task)
  // ==========================================

  describe("DELETE /tasks/:id", () => {
    it("deletes task and returns 204 for Admin", async () => {
      currentRole = Role.Admin;
      vi.mocked(TaskService.deleteTask).mockResolvedValueOnce({
        data: { success: true } as any,
      });

      const res = await app.inject({
        method: "DELETE",
        url: `/tasks/${mockTaskId}`,
      });

      expect(res.statusCode).toBe(204);
      expect(TaskService.deleteTask).toHaveBeenCalledWith(
        mockTaskId,
        mockTenantId,
      );
    });

    it("returns 403 Forbidden for Manager or Member", async () => {
      currentRole = Role.Manager;
      const res = await app.inject({
        method: "DELETE",
        url: `/tasks/${mockTaskId}`,
      });

      expect(res.statusCode).toBe(403);
    });

    it("returns 404 when task is not found", async () => {
      currentRole = Role.Owner;
      vi.mocked(TaskService.deleteTask).mockResolvedValueOnce({
        error: "NOT_FOUND",
        resource: "Task",
      });

      const res = await app.inject({
        method: "DELETE",
        url: `/tasks/${mockTaskId}`,
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ==========================================
  // 12. POST /tasks/:id/complete (Complete Task)
  // ==========================================

  describe("POST /tasks/:id/complete", () => {
    it("marks task complete and returns 200", async () => {
      const completed = {
        id: mockTaskId,
        status: "completed",
        progressPercent: 100,
        completedAt: new Date().toISOString(),
      };

      vi.mocked(TaskService.completeTask).mockResolvedValueOnce({
        data: completed as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/tasks/${mockTaskId}/complete`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: completed });
      expect(TaskService.completeTask).toHaveBeenCalledWith(
        mockTaskId,
        mockTenantId,
      );
    });

    it("returns 404 when task to complete is not found", async () => {
      vi.mocked(TaskService.completeTask).mockResolvedValueOnce({
        error: "NOT_FOUND",
        resource: "Task",
      });

      const res = await app.inject({
        method: "POST",
        url: `/tasks/${mockTaskId}/complete`,
      });

      expect(res.statusCode).toBe(404);
    });
  });
});
