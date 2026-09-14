/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  requireProjectAccess,
  generateProjectAccessCacheKey,
  invalidateProjectAccessCache,
} from "@/plugins/rbac.plugin.js";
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

describe("requireProjectAccess plugin guard", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const projectId = "33333333-3333-3333-3333-333333333333";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const buildTestApp = async (options?: { paramName?: string }) => {
    const app = Fastify();
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);

    const param = options?.paramName ?? "projectId";

    app.get(
      `/projects/:${param}/resource`,
      { preHandler: [requireProjectAccess(options)] },
      async () => ({ success: true }),
    );

    return app;
  };

  it("rejects with 403 when tenantId or userId is missing", async () => {
    const app = await buildTestApp();
    const res = await app.inject({
      method: "GET",
      url: `/projects/${projectId}/resource`,
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("FORBIDDEN");
  });

  it("bypasses project membership check for Role.Owner", async () => {
    const app = await buildTestApp();
    app.addHook("onRequest", async (req) => {
      req.tenantId = tenantId;
      req.userId = userId;
      req.userRole = Role.Owner;
    });

    const res = await app.inject({
      method: "GET",
      url: `/projects/${projectId}/resource`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().success).toBe(true);
    expect(prisma.projectMember.findFirst).not.toHaveBeenCalled();
  });

  it("bypasses project membership check for Role.Admin", async () => {
    const app = await buildTestApp();
    app.addHook("onRequest", async (req) => {
      req.tenantId = tenantId;
      req.userId = userId;
      req.userRole = Role.Admin;
    });

    const res = await app.inject({
      method: "GET",
      url: `/projects/${projectId}/resource`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().success).toBe(true);
    expect(prisma.projectMember.findFirst).not.toHaveBeenCalled();
  });

  it("allows access when positive result is cached in Redis", async () => {
    const app = await buildTestApp();
    app.addHook("onRequest", async (req) => {
      req.tenantId = tenantId;
      req.userId = userId;
      req.userRole = Role.Member;
    });

    vi.mocked(cacheService.get).mockResolvedValueOnce(true);

    const res = await app.inject({
      method: "GET",
      url: `/projects/${projectId}/resource`,
    });

    expect(res.statusCode).toBe(200);
    expect(cacheService.get).toHaveBeenCalledWith(
      generateProjectAccessCacheKey(tenantId, projectId, userId),
    );
    expect(prisma.projectMember.findFirst).not.toHaveBeenCalled();
  });

  it("immediately denies access when negative result is cached in Redis", async () => {
    const app = await buildTestApp();
    app.addHook("onRequest", async (req) => {
      req.tenantId = tenantId;
      req.userId = userId;
      req.userRole = Role.Member;
    });

    vi.mocked(cacheService.get).mockResolvedValueOnce(false);

    const res = await app.inject({
      method: "GET",
      url: `/projects/${projectId}/resource`,
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("FORBIDDEN");
    expect(prisma.projectMember.findFirst).not.toHaveBeenCalled();
  });

  it("allows access and sets cache when user is in ProjectMember table", async () => {
    const app = await buildTestApp();
    app.addHook("onRequest", async (req) => {
      req.tenantId = tenantId;
      req.userId = userId;
      req.userRole = Role.Member;
    });

    vi.mocked(cacheService.get).mockResolvedValueOnce(null);
    vi.mocked(prisma.projectMember.findFirst).mockResolvedValueOnce({
      id: "member-1",
    } as any);

    const res = await app.inject({
      method: "GET",
      url: `/projects/${projectId}/resource`,
    });

    expect(res.statusCode).toBe(200);
    expect(prisma.projectMember.findFirst).toHaveBeenCalledWith({
      where: {
        projectId,
        tenantId,
        userId,
        deletedAt: null,
      },
      select: { id: true },
    });
    expect(cacheService.set).toHaveBeenCalledWith(
      generateProjectAccessCacheKey(tenantId, projectId, userId),
      true,
      30,
    );
  });

  it("allows access and sets cache when user is project creator (fallback)", async () => {
    const app = await buildTestApp();
    app.addHook("onRequest", async (req) => {
      req.tenantId = tenantId;
      req.userId = userId;
      req.userRole = Role.Member;
    });

    vi.mocked(cacheService.get).mockResolvedValueOnce(null);
    vi.mocked(prisma.projectMember.findFirst).mockResolvedValueOnce(null);
    vi.mocked(prisma.project.findFirst).mockResolvedValueOnce({
      id: projectId,
    } as any);

    const res = await app.inject({
      method: "GET",
      url: `/projects/${projectId}/resource`,
    });

    expect(res.statusCode).toBe(200);
    expect(prisma.project.findFirst).toHaveBeenCalledWith({
      where: {
        id: projectId,
        tenantId,
        createdBy: userId,
        deletedAt: null,
      },
      select: { id: true },
    });
    expect(cacheService.set).toHaveBeenCalledWith(
      generateProjectAccessCacheKey(tenantId, projectId, userId),
      true,
      30,
    );
  });

  it("denies access with 403 and caches negative result when not a member or creator", async () => {
    const app = await buildTestApp();
    app.addHook("onRequest", async (req) => {
      req.tenantId = tenantId;
      req.userId = userId;
      req.userRole = Role.Viewer;
    });

    vi.mocked(cacheService.get).mockResolvedValueOnce(null);
    vi.mocked(prisma.projectMember.findFirst).mockResolvedValueOnce(null);
    vi.mocked(prisma.project.findFirst).mockResolvedValueOnce(null);

    const res = await app.inject({
      method: "GET",
      url: `/projects/${projectId}/resource`,
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("FORBIDDEN");
    expect(cacheService.set).toHaveBeenCalledWith(
      generateProjectAccessCacheKey(tenantId, projectId, userId),
      false,
      15,
    );
  });

  it("supports custom paramName option (e.g. id)", async () => {
    const app = await buildTestApp({ paramName: "id" });
    app.addHook("onRequest", async (req) => {
      req.tenantId = tenantId;
      req.userId = userId;
      req.userRole = Role.Member;
    });

    vi.mocked(cacheService.get).mockResolvedValueOnce(true);

    const res = await app.inject({
      method: "GET",
      url: `/projects/${projectId}/resource`,
    });

    expect(res.statusCode).toBe(200);
  });

  it("invalidates cache key correctly", async () => {
    await invalidateProjectAccessCache(tenantId, projectId, userId);
    expect(cacheService.del).toHaveBeenCalledWith(
      generateProjectAccessCacheKey(tenantId, projectId, userId),
    );
  });
});
