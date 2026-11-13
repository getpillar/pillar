/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { directoryRoutes } from "@/modules/projects/routes/directory.routes.js";
import * as DirectoryService from "@/modules/projects/services/directory.service.js";
import { verifyUserProjectAccess } from "@/plugins/rbac.plugin.js";

vi.mock("@/modules/projects/services/directory.service.js", () => ({
  getProjectDirectory: vi.fn(),
  getProjectMembers: vi.fn(),
  addProjectMember: vi.fn(),
  removeProjectMember: vi.fn(),
  createProjectContact: vi.fn(),
  updateProjectContact: vi.fn(),
  deleteProjectContact: vi.fn(),
  getProjectContactById: vi.fn(),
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

describe("Directory Routes — OpenAPI, Zod, RBAC & Project Access", () => {
  let app: any;
  let currentRole: Role | undefined;

  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const projectId = "33333333-3333-3333-3333-333333333333";
  const contactId = "44444444-4444-4444-4444-444444444444";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Manager;
    vi.mocked(verifyUserProjectAccess).mockResolvedValue(true);
    vi.mocked(DirectoryService.getProjectContactById).mockResolvedValue({
      data: { id: contactId, projectId } as any,
    });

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
      req.userPermissions = [];
    });

    await app.register(directoryRoutes, { prefix: "/directory" });
    await app.ready();
  });

  it("lists project directory with pagination headers on GET /directory/projects/:projectId", async () => {
    vi.mocked(DirectoryService.getProjectDirectory).mockResolvedValueOnce({
      data: [
        { id: contactId, name: "Alice Smith", type: "project_contact" },
      ] as any,
      pagination: { total: 1, page: 1, limit: 10, totalPages: 1 },
    });

    const res = await app.inject({
      method: "GET",
      url: `/directory/projects/${projectId}?page=1&limit=10`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["x-total-count"]).toBe("1");
    expect(res.headers["x-page"]).toBe("1");
    expect(res.headers["x-limit"]).toBe("10");
    expect(res.headers["x-total-pages"]).toBe("1");
  });

  it("creates project contact on POST /directory after verifying project access", async () => {
    vi.mocked(DirectoryService.createProjectContact).mockResolvedValueOnce({
      data: { id: contactId, name: "Bob Builder", projectId } as any,
    });

    const res = await app.inject({
      method: "POST",
      url: "/directory",
      payload: {
        projectId,
        name: "Bob Builder",
        role: "Superintendent",
      },
    });

    expect(res.statusCode).toBe(201);
    expect(verifyUserProjectAccess).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      projectId,
    );
  });

  it("validates role enum on POST /directory/projects/:projectId/members", async () => {
    const invalidRes = await app.inject({
      method: "POST",
      url: `/directory/projects/${projectId}/members`,
      payload: {
        userId,
        role: "invalid_role",
      },
    });

    expect(invalidRes.statusCode).toBe(400);

    vi.mocked(DirectoryService.addProjectMember).mockResolvedValueOnce({
      data: { id: "pm-1", userId, role: "manager" } as any,
    });

    const validRes = await app.inject({
      method: "POST",
      url: `/directory/projects/${projectId}/members`,
      payload: {
        userId,
        role: "manager",
      },
    });

    expect(validRes.statusCode).toBe(201);
  });

  it("restricts DELETE /directory/:id to Owner/Admin", async () => {
    currentRole = Role.Viewer;
    const forbiddenRes = await app.inject({
      method: "DELETE",
      url: `/directory/${contactId}`,
    });
    expect(forbiddenRes.statusCode).toBe(403);

    currentRole = Role.Admin;
    vi.mocked(DirectoryService.deleteProjectContact).mockResolvedValueOnce({
      data: { id: contactId },
    } as any);

    const allowedRes = await app.inject({
      method: "DELETE",
      url: `/directory/${contactId}`,
    });
    expect(allowedRes.statusCode).toBe(204);
  });
});
