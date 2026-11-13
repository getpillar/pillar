/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { activityRoutes } from "@/modules/projects/routes/activity.routes.js";
import * as ActivityService from "@/modules/projects/services/activity.service.js";

vi.mock("@/modules/projects/services/activity.service.js", () => ({
  getProjectActivity: vi.fn(),
  getRecentTenantActivity: vi.fn(),
  getEntityActivity: vi.fn(),
  getActivityStats: vi.fn(),
  logActivity: vi.fn(),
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

describe("Activity Routes — OpenAPI, Zod, Pagination & Headers", () => {
  let app: any;
  let currentRole: Role | undefined;

  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const projectId = "33333333-3333-3333-3333-333333333333";
  const entityId = "44444444-4444-4444-4444-444444444444";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Manager;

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

    await app.register(activityRoutes, { prefix: "/activity" });
    await app.ready();
  });

  it("lists project activity with pagination headers", async () => {
    vi.mocked(ActivityService.getProjectActivity).mockResolvedValueOnce({
      data: {
        items: [{ id: "act-1", action: "create" }] as any,
        meta: { total: 25, page: 1, limit: 10, totalPages: 3 },
      },
    });

    const res = await app.inject({
      method: "GET",
      url: `/activity/projects/${projectId}?page=1&limit=10`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["x-total-count"]).toBe("25");
    expect(res.headers["x-page"]).toBe("1");
    expect(res.headers["x-limit"]).toBe("10");
    expect(res.headers["x-total-pages"]).toBe("3");
  });

  it("returns 404 when project is not found on GET /activity/projects/:projectId", async () => {
    vi.mocked(ActivityService.getProjectActivity).mockResolvedValueOnce({
      error: "NOT_FOUND",
    });

    const res = await app.inject({
      method: "GET",
      url: `/activity/projects/${projectId}`,
    });

    expect(res.statusCode).toBe(404);
  });

  it("lists recent tenant activity with pagination headers", async () => {
    vi.mocked(ActivityService.getRecentTenantActivity).mockResolvedValueOnce({
      data: {
        items: [{ id: "act-2" }] as any,
        meta: { total: 10, page: 1, limit: 20, totalPages: 1 },
      },
    });

    const res = await app.inject({
      method: "GET",
      url: "/activity/recent?page=1&limit=20",
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["x-total-count"]).toBe("10");
  });

  it("gets entity activity log on GET /activity/entity/:entityType/:entityId", async () => {
    vi.mocked(ActivityService.getEntityActivity).mockResolvedValueOnce({
      data: {
        items: [{ id: "act-3" }] as any,
        meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
      },
    });

    const res = await app.inject({
      method: "GET",
      url: `/activity/entity/project/${entityId}?page=1&limit=10`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["x-total-count"]).toBe("1");
  });

  it("bounds days query on GET /activity/stats (1..365)", async () => {
    const invalidRes = await app.inject({
      method: "GET",
      url: "/activity/stats?days=500",
    });
    expect(invalidRes.statusCode).toBe(400);

    vi.mocked(ActivityService.getActivityStats).mockResolvedValueOnce({
      totalActivities: 42,
      byAction: {},
      byEntity: {},
    } as any);

    const validRes = await app.inject({
      method: "GET",
      url: "/activity/stats?days=30",
    });
    expect(validRes.statusCode).toBe(200);
  });
});
