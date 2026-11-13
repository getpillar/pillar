/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role, Permission } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { projectRoutes } from "@/modules/projects/routes/project.routes.js";
import * as ProjectService from "@/modules/projects/services/project.service.js";
import * as ProjectHealthService from "@/modules/projects/services/project-health.service.js";
import * as ScopeCreepService from "@/modules/projects/services/scope-creep.service.js";
import { verifyUserProjectAccess } from "@/plugins/rbac.plugin.js";

vi.mock("@/modules/projects/services/project.service.js", () => ({
  getProjects: vi.fn(),
  getProjectById: vi.fn(),
  getProjectDashboard: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  archiveProject: vi.fn(),
  unarchiveProject: vi.fn(),
  deleteProject: vi.fn(),
  bulkCreateProjects: vi.fn(),
}));

vi.mock("@/modules/projects/services/project-health.service.js", () => ({
  getProjectHealth: vi.fn(),
}));

vi.mock("@/modules/projects/services/scope-creep.service.js", () => ({
  getScopeCreepData: vi.fn(),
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

describe("Project Routes — OpenAPI, Zod, RBAC, Idempotency & Headers", () => {
  let app: any;
  let currentRole: Role | undefined;
  let currentPermissions: Permission[] = [];

  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const projectId = "33333333-3333-3333-3333-333333333333";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Manager;
    currentPermissions = [
      Permission.WRITE_PROJECTS,
      Permission.DELETE_PROJECTS,
    ];
    vi.mocked(verifyUserProjectAccess).mockResolvedValue(true);

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);
    app.decorate(
      "requireIdempotency",
      vi.fn(async () => {}),
    );
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = tenantId;
      req.userId = userId;
      req.userRole = currentRole;
      req.userPermissions = currentPermissions;
    });

    await app.register(projectRoutes, { prefix: "/projects" });
    await app.ready();
  });

  it("lists projects with bounded pagination headers and filter query", async () => {
    vi.mocked(ProjectService.getProjects).mockResolvedValueOnce({
      data: [{ id: projectId, name: "Skyline Tower" }] as any,
      meta: { total: 42, page: 2, limit: 10, totalPages: 5 },
    });

    const res = await app.inject({
      method: "GET",
      url: "/projects?page=2&limit=10&status=active&search=Skyline",
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["x-total-count"]).toBe("42");
    expect(res.headers["x-page"]).toBe("2");
    expect(res.headers["x-limit"]).toBe("10");
    expect(res.headers["x-total-pages"]).toBe("5");
    expect(ProjectService.getProjects).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId,
        page: 2,
        limit: 10,
        status: "active",
        search: "Skyline",
      }),
    );
  });

  it("rejects invalid UUID param on GET /:id with 400", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/projects/not-a-uuid",
    });

    expect(res.statusCode).toBe(400);
    expect(ProjectService.getProjectById).not.toHaveBeenCalled();
  });

  it("returns 404 when project is not found on GET /:id", async () => {
    vi.mocked(ProjectService.getProjectById).mockResolvedValueOnce(null);

    const res = await app.inject({
      method: "GET",
      url: `/projects/${projectId}`,
    });

    expect(res.statusCode).toBe(404);
  });

  it("creates project with idempotency guard on POST /projects", async () => {
    vi.mocked(ProjectService.createProject).mockResolvedValueOnce({
      id: projectId,
      name: "Harbor View",
      status: "active",
    } as any);

    const res = await app.inject({
      method: "POST",
      url: "/projects",
      payload: {
        name: "Harbor View",
        projectType: "commercial",
        budget: 500000,
        currency: "USD",
      },
    });

    expect(res.statusCode).toBe(201);
    expect(ProjectService.createProject).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId,
        userId,
        name: "Harbor View",
        projectType: "commercial",
      }),
    );
  });

  it("rejects unarchiveProject with 400 on invalid status without silent fallback", async () => {
    const res = await app.inject({
      method: "POST",
      url: `/projects/${projectId}/unarchive`,
      payload: {
        status: "invalid_status",
      },
    });

    expect(res.statusCode).toBe(400);
    expect(ProjectService.unarchiveProject).not.toHaveBeenCalled();
  });

  it("restricts DELETE /projects/:id to Owner/Admin and handles financial obligations conflict", async () => {
    currentRole = Role.Viewer;
    currentPermissions = [];
    const forbiddenRes = await app.inject({
      method: "DELETE",
      url: `/projects/${projectId}`,
    });
    expect(forbiddenRes.statusCode).toBe(403);

    currentRole = Role.Admin;
    currentPermissions = [Permission.DELETE_PROJECTS];
    vi.mocked(ProjectService.deleteProject).mockResolvedValueOnce({
      error: "ACTIVE_FINANCIAL_OBLIGATIONS",
      message: "Project has active purchase orders and cannot be deleted",
    });

    const conflictRes = await app.inject({
      method: "DELETE",
      url: `/projects/${projectId}`,
    });
    expect(conflictRes.statusCode).toBe(400);
  });

  it("validates bulk import bound [1..100] and calls service on POST /projects/bulk-import", async () => {
    const emptyRes = await app.inject({
      method: "POST",
      url: "/projects/bulk-import",
      payload: [],
    });
    expect(emptyRes.statusCode).toBe(400);

    vi.mocked(ProjectService.bulkCreateProjects).mockResolvedValueOnce({
      count: 1,
    } as any);

    const validRes = await app.inject({
      method: "POST",
      url: "/projects/bulk-import",
      payload: [{ name: "Bulk Proj 1", projectType: "residential" }],
    });
    expect(validRes.statusCode).toBe(201);
    expect(ProjectService.bulkCreateProjects).toHaveBeenCalled();
  });

  it("guards GET /projects/:id/health with project access and returns 404 when missing", async () => {
    vi.mocked(ProjectHealthService.getProjectHealth).mockResolvedValueOnce(
      null,
    );

    const res = await app.inject({
      method: "GET",
      url: `/projects/${projectId}/health`,
    });

    expect(res.statusCode).toBe(404);
  });

  it("guards GET /projects/:id/scope-creep and returns 404 on unknown project", async () => {
    vi.mocked(ScopeCreepService.getScopeCreepData).mockResolvedValueOnce({
      error: "NOT_FOUND",
    });

    const res = await app.inject({
      method: "GET",
      url: `/projects/${projectId}/scope-creep`,
    });

    expect(res.statusCode).toBe(404);
  });
});
