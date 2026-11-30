/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { timelineRoutes } from "@/modules/projects/routes/timeline.routes.js";
import * as TimelineService from "@/modules/projects/services/timeline.service.js";
import { verifyUserProjectAccess } from "@/plugins/rbac.plugin.js";

vi.mock("@/modules/projects/services/timeline.service.js", () => ({
  getTimelineData: vi.fn(),
  getTaskById: vi.fn(),
  updateTaskDates: vi.fn(),
  updateTaskProgress: vi.fn(),
  updateTaskDependencies: vi.fn(),
  getCriticalPath: vi.fn(),
  getOverdueTasks: vi.fn(),
}));

vi.mock("@/plugins/rbac.plugin.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/plugins/rbac.plugin.js")>();
  return {
    ...actual,
    requireProjectAccess: () => async () => {},
    verifyUserProjectAccess: vi.fn().mockResolvedValue(true),
  };
});

describe("Timeline Routes — OpenAPI, Zod, RBAC, Validation & Headers", () => {
  let app: any;
  let currentRole: Role | undefined;

  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const projectId = "33333333-3333-3333-3333-333333333333";
  const taskId = "44444444-4444-4444-4444-444444444444";
  const depId = "55555555-5555-5555-5555-555555555555";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Manager;
    vi.mocked(verifyUserProjectAccess).mockResolvedValue(true);
    vi.mocked(TimelineService.getTaskById).mockResolvedValue({
      data: { id: taskId, projectId } as any,
    });

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = tenantId;
      req.userId = userId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(timelineRoutes, { prefix: "/timeline" });
    await app.ready();
  });

  it("lists timeline data with pagination headers on GET /timeline/projects/:projectId", async () => {
    vi.mocked(TimelineService.getTimelineData).mockResolvedValueOnce({
      data: {
        tasks: [{ id: taskId, title: "Framing" }] as any,
        meta: { total: 10, page: 1, limit: 20, totalPages: 1 },
        project: { id: projectId, name: "Test Project" },
        summary: {},
      } as any,
    });

    const res = await app.inject({
      method: "GET",
      url: `/timeline/projects/${projectId}?page=1&limit=20`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["x-total-count"]).toBe("10");
    expect(res.headers["x-page"]).toBe("1");
    expect(res.headers["x-limit"]).toBe("20");
    expect(res.headers["x-total-pages"]).toBe("1");
  });

  it("validates dueDate >= startDate on PATCH /timeline/tasks/:taskId/dates", async () => {
    const invalidRes = await app.inject({
      method: "PATCH",
      url: `/timeline/tasks/${taskId}/dates`,
      payload: {
        startDate: "2026-12-31T00:00:00.000Z",
        dueDate: "2026-01-01T00:00:00.000Z",
      },
    });

    expect(invalidRes.statusCode).toBe(400);
    expect(TimelineService.updateTaskDates).not.toHaveBeenCalled();

    vi.mocked(TimelineService.updateTaskDates).mockResolvedValueOnce({
      data: { id: taskId } as any,
    });

    const validRes = await app.inject({
      method: "PATCH",
      url: `/timeline/tasks/${taskId}/dates`,
      payload: {
        startDate: "2026-01-01T00:00:00.000Z",
        dueDate: "2026-12-31T00:00:00.000Z",
      },
    });

    expect(validRes.statusCode).toBe(200);
  });

  it("validates progress 0..100 on PATCH /timeline/tasks/:taskId/progress", async () => {
    const outOfBoundsRes = await app.inject({
      method: "PATCH",
      url: `/timeline/tasks/${taskId}/progress`,
      payload: {
        progress: 150,
      },
    });

    expect(outOfBoundsRes.statusCode).toBe(400);

    vi.mocked(TimelineService.updateTaskProgress).mockResolvedValueOnce({
      data: { id: taskId, progress: 75 } as any,
    });

    const validRes = await app.inject({
      method: "PATCH",
      url: `/timeline/tasks/${taskId}/progress`,
      payload: {
        progress: 75,
      },
    });

    expect(validRes.statusCode).toBe(200);
  });

  it("handles circular dependency CONFLICT with 409 on PATCH /timeline/tasks/:taskId/dependencies", async () => {
    vi.mocked(TimelineService.updateTaskDependencies).mockResolvedValueOnce({
      error: "CIRCULAR_DEPENDENCY",
      message: "Circular dependency detected",
    });

    const res = await app.inject({
      method: "PATCH",
      url: `/timeline/tasks/${taskId}/dependencies`,
      payload: {
        dependsOn: [depId],
      },
    });

    expect(res.statusCode).toBe(409);
  });

  it("gets critical path tasks on GET /timeline/projects/:projectId/critical-path", async () => {
    vi.mocked(TimelineService.getCriticalPath).mockResolvedValueOnce({
      data: [{ id: taskId }] as any,
    });

    const res = await app.inject({
      method: "GET",
      url: `/timeline/projects/${projectId}/critical-path`,
    });

    expect(res.statusCode).toBe(200);
    expect(TimelineService.getCriticalPath).toHaveBeenCalledWith(
      projectId,
      expect.any(String),
      expect.objectContaining({}),
    );
  });

  it("passes includeCompleted query param to getCriticalPath", async () => {
    vi.mocked(TimelineService.getCriticalPath).mockResolvedValueOnce({
      data: [{ id: taskId }] as any,
    });

    const res = await app.inject({
      method: "GET",
      url: `/timeline/projects/${projectId}/critical-path?includeCompleted=false`,
    });

    expect(res.statusCode).toBe(200);
    expect(TimelineService.getCriticalPath).toHaveBeenCalledWith(
      projectId,
      expect.any(String),
      expect.objectContaining({ includeCompleted: false }),
    );
  });

  it("returns 404 when project not found on critical-path route", async () => {
    vi.mocked(TimelineService.getCriticalPath).mockResolvedValueOnce({
      error: "NOT_FOUND",
    });

    const res = await app.inject({
      method: "GET",
      url: `/timeline/projects/${projectId}/critical-path`,
    });

    expect(res.statusCode).toBe(404);
  });
});
