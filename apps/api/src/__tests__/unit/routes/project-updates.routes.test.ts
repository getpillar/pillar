/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { projectUpdateRoutes } from "@/modules/projects/routes/project-updates.routes.js";
import * as ProjectUpdatesService from "@/modules/projects/services/project-updates.service.js";
import { verifyUserProjectAccess } from "@/plugins/rbac.plugin.js";

vi.mock("@/modules/projects/services/project-updates.service.js", () => ({
  getProjectUpdates: vi.fn(),
  createProjectUpdate: vi.fn(),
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

describe("Project Updates Routes — OpenAPI, Zod, RBAC & Pagination", () => {
  let app: any;
  let currentRole: Role | undefined;

  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const projectId = "33333333-3333-3333-3333-333333333333";
  const updateId = "44444444-4444-4444-4444-444444444444";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Manager;
    vi.mocked(verifyUserProjectAccess).mockResolvedValue(true);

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

    await app.register(projectUpdateRoutes, { prefix: "/project-updates" });
    await app.ready();
  });

  it("lists project updates with pagination headers on GET /project-updates/projects/:projectId/updates", async () => {
    vi.mocked(ProjectUpdatesService.getProjectUpdates).mockResolvedValueOnce({
      data: {
        items: [{ id: updateId, title: "Milestone Reached" }] as any,
        meta: { total: 3, page: 1, limit: 10, totalPages: 1 },
      },
    });

    const res = await app.inject({
      method: "GET",
      url: `/project-updates/projects/${projectId}/updates?page=1&limit=10`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["x-total-count"]).toBe("3");
    expect(res.headers["x-page"]).toBe("1");
    expect(res.headers["x-limit"]).toBe("10");
    expect(res.headers["x-total-pages"]).toBe("1");
  });

  it("rejects Viewer with 403 on POST /project-updates/projects/:projectId/updates", async () => {
    currentRole = Role.Viewer;
    const res = await app.inject({
      method: "POST",
      url: `/project-updates/projects/${projectId}/updates`,
      payload: {
        title: "Unauthorized Update",
        body: "Some content here that is at least 3 characters...",
      },
    });

    expect(res.statusCode).toBe(403);
    expect(ProjectUpdatesService.createProjectUpdate).not.toHaveBeenCalled();
  });

  it("creates project update for Manager after verifying project access", async () => {
    vi.mocked(ProjectUpdatesService.createProjectUpdate).mockResolvedValueOnce({
      data: {
        id: updateId,
        title: "Foundation Complete",
        projectId,
      } as any,
    });

    const res = await app.inject({
      method: "POST",
      url: `/project-updates/projects/${projectId}/updates`,
      payload: {
        title: "Foundation Complete",
        body: "All concrete foundation footings poured and inspected.",
      },
    });

    expect(res.statusCode).toBe(201);
    expect(ProjectUpdatesService.createProjectUpdate).toHaveBeenCalled();
  });
});
