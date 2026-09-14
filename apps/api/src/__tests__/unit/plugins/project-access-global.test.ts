/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import { projectAccessPlugin } from "@/plugins/project-access.plugin.js";
import { Role } from "@pillar/shared";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    projectMember: {
      findFirst: vi.fn(),
    },
    project: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
  },
}));

describe("projectAccessPlugin global enforcement", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const projectId = "33333333-3333-3333-3333-333333333333";
  const otherId = "44444444-4444-4444-4444-444444444444";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const buildTestApp = async () => {
    const app = Fastify();
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);

    await app.register(projectAccessPlugin);

    // 1. Route with :projectId param (e.g. tasks under a project)
    app.get("/api/v1/tasks/projects/:projectId", async (req) => ({
      success: true,
      projectId: req.projectId,
    }));

    // 2. Route with query parameter (e.g. expenses filtered by projectId)
    app.get("/api/v1/expenses", async (req) => ({
      success: true,
      projectId: req.projectId,
    }));

    // 3. Route with body projectId (e.g. task creation)
    app.post("/api/v1/tasks", async (req) => ({
      success: true,
      projectId: req.projectId,
    }));

    // 4. Route with bulk body [{ projectId }]
    app.post("/api/v1/tasks/bulk-import", async (req) => ({
      success: true,
      projectId: req.projectId,
    }));

    // 5. Route for project entity by :id
    app.get("/api/v1/projects/:id", async (req) => ({
      success: true,
      projectId: req.projectId,
    }));

    // 6. Route for non-project entity with :id (e.g. task details)
    app.get("/api/v1/tasks/:id", async (req) => ({
      success: true,
      paramId: (req.params as any).id,
    }));

    // 7. Public route
    app.get("/health", async () => ({ status: "ok" }));
    app.post("/api/v1/auth/login", async () => ({ token: "jwt" }));

    return app;
  };

  it("skips unauthenticated requests without throwing", async () => {
    const app = await buildTestApp();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/tasks/projects/${projectId}`,
    });

    // Skips project plugin check; handler returns success (or auth guard handles it in real app)
    expect(res.statusCode).toBe(200);
    expect(prisma.projectMember.findFirst).not.toHaveBeenCalled();
  });

  it("skips public endpoints even if tenant or user is set", async () => {
    const app = await buildTestApp();
    app.addHook("onRequest", async (req) => {
      req.tenantId = tenantId;
      req.userId = userId;
    });

    const res = await app.inject({
      method: "GET",
      url: "/health",
    });

    expect(res.statusCode).toBe(200);
    expect(prisma.projectMember.findFirst).not.toHaveBeenCalled();
  });

  describe("route parameter :projectId enforcement", () => {
    it("blocks non-member user with 403 on :projectId route", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
        req.userId = userId;
        req.userRole = Role.Member;
      });

      vi.mocked(cacheService.get).mockResolvedValue(null);
      vi.mocked(prisma.projectMember.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/tasks/projects/${projectId}`,
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
      expect(prisma.projectMember.findFirst).toHaveBeenCalledWith({
        where: { projectId, tenantId, userId, deletedAt: null },
        select: { id: true },
      });
    });

    it("allows member user on :projectId route and decorates req.projectId", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
        req.userId = userId;
        req.userRole = Role.Member;
      });

      vi.mocked(cacheService.get).mockResolvedValue(null);
      vi.mocked(prisma.projectMember.findFirst).mockResolvedValue({
        id: "mem-1",
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/tasks/projects/${projectId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().projectId).toBe(projectId);
    });

    it("bypasses check for Role.Owner and Role.Admin", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
        req.userId = userId;
        req.userRole = Role.Admin;
      });

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/tasks/projects/${projectId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(prisma.projectMember.findFirst).not.toHaveBeenCalled();
    });
  });

  describe("query parameter ?projectId=... enforcement", () => {
    it("blocks non-member query on /api/v1/expenses?projectId=...", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
        req.userId = userId;
        req.userRole = Role.Member;
      });

      vi.mocked(cacheService.get).mockResolvedValue(null);
      vi.mocked(prisma.projectMember.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/expenses?projectId=${projectId}`,
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    });

    it("allows member query on /api/v1/expenses?projectId=...", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
        req.userId = userId;
        req.userRole = Role.Member;
      });

      vi.mocked(cacheService.get).mockResolvedValue(null);
      vi.mocked(prisma.projectMember.findFirst).mockResolvedValue({
        id: "mem-1",
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/expenses?projectId=${projectId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().projectId).toBe(projectId);
    });
  });

  describe("body parameter { projectId } enforcement", () => {
    it("blocks non-member creating a task with { projectId }", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
        req.userId = userId;
        req.userRole = Role.Member;
      });

      vi.mocked(cacheService.get).mockResolvedValue(null);
      vi.mocked(prisma.projectMember.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/tasks",
        payload: { projectId, title: "Pour Foundation" },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    });

    it("blocks non-member bulk importing tasks with [{ projectId }]", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
        req.userId = userId;
        req.userRole = Role.Member;
      });

      vi.mocked(cacheService.get).mockResolvedValue(null);
      vi.mocked(prisma.projectMember.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/tasks/bulk-import",
        payload: [{ projectId, title: "Task 1" }],
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
    });
  });

  describe("project entity /api/v1/projects/:id enforcement", () => {
    it("enforces project access on /api/v1/projects/:id", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
        req.userId = userId;
        req.userRole = Role.Member;
      });

      vi.mocked(cacheService.get).mockResolvedValue(null);
      vi.mocked(prisma.projectMember.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/projects/${projectId}`,
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("FORBIDDEN");
      expect(prisma.projectMember.findFirst).toHaveBeenCalledWith({
        where: { projectId, tenantId, userId, deletedAt: null },
        select: { id: true },
      });
    });

    it("does NOT treat non-project route :id as projectId (e.g. /tasks/:id)", async () => {
      const app = await buildTestApp();
      app.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
        req.userId = userId;
        req.userRole = Role.Member;
      });

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/tasks/${otherId}`,
      });

      // Does not trigger projectMember query because tasks/:id is not a project entity route
      expect(res.statusCode).toBe(200);
      expect(res.json().paramId).toBe(otherId);
      expect(prisma.projectMember.findFirst).not.toHaveBeenCalled();
    });
  });
});
