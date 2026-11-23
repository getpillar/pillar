/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify, { FastifyInstance } from "fastify";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { Role, Permission } from "@pillar/shared";
import {
  projectAccessPlugin,
  resolveEntityProjectId,
  detectEntityType,
} from "@/plugins/project-access.plugin.js";
import { getUserAllowedProjectIds } from "@/plugins/rbac.plugin.js";
import * as RFIService from "@/modules/rfis/services/rfi.service.js";
import * as TaskService from "@/modules/tasks/services/task.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    projectMember: { findFirst: vi.fn(), findMany: vi.fn() },
    project: { findFirst: vi.fn(), findMany: vi.fn() },
    task: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn() },
    rFI: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn() },
    changeOrder: { findFirst: vi.fn(), findMany: vi.fn() },
    submittal: { findFirst: vi.fn(), findMany: vi.fn() },
    inspection: { findFirst: vi.fn(), findMany: vi.fn() },
    punchListItem: { findFirst: vi.fn(), findMany: vi.fn() },
    dailyReport: { findFirst: vi.fn(), findMany: vi.fn() },
    weatherDelay: { findFirst: vi.fn(), findMany: vi.fn() },
    permit: { findFirst: vi.fn(), findMany: vi.fn() },
    purchaseOrder: { findFirst: vi.fn(), findMany: vi.fn() },
    safetyIncident: { findFirst: vi.fn(), findMany: vi.fn() },
    paymentApplication: { findFirst: vi.fn(), findMany: vi.fn() },
    photo: { findFirst: vi.fn(), findMany: vi.fn() },
    document: { findFirst: vi.fn(), findMany: vi.fn() },
    fipChecklist: { findFirst: vi.fn(), findMany: vi.fn() },
    utilityLocate: { findFirst: vi.fn(), findMany: vi.fn() },
    siteLogisticsPlan: { findFirst: vi.fn(), findMany: vi.fn() },
    toolCribItem: { findFirst: vi.fn(), findMany: vi.fn() },
    dumpsterSwap: { findFirst: vi.fn(), findMany: vi.fn() },
    concretePour: { findFirst: vi.fn(), findMany: vi.fn() },
    tenantMembership: { findFirst: vi.fn() },
    activityLog: { create: vi.fn() },
  },
  runInTransaction: vi.fn().mockImplementation(async (cb) => {
    return cb(prisma);
  }),
}));

vi.mock("@/plugins/cache.plugin.js", () => {
  const store = new Map<string, unknown>();
  return {
    cacheService: {
      get: vi
        .fn()
        .mockImplementation(async (key: string) => store.get(key) ?? null),
      set: vi.fn().mockImplementation(async (key: string, value: unknown) => {
        store.set(key, value);
      }),
      del: vi.fn().mockImplementation(async (key: string) => {
        store.delete(key);
      }),
      _store: store,
    },
  };
});

describe("SEC-01: Project Authorization & IDOR Protection", () => {
  const tenantId = "tenant-1111-1111-1111-111111111111";
  const userId = "user-2222-2222-2222-222222222222";
  const projectAlpha = "00000000-0000-0000-0000-000000000001";
  const projectBeta = "00000000-0000-0000-0000-000000000002";
  const alphaRfiId = "11111111-1111-1111-1111-111111111111";
  const betaRfiId = "22222222-2222-2222-2222-222222222222";
  const betaTaskId = "33333333-3333-3333-3333-333333333333";

  let app: FastifyInstance;

  beforeEach(async () => {
    vi.clearAllMocks();
    (cacheService as any)._store.clear();

    app = Fastify();

    // Fastify request decorators with undefined default
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (request) => {
      request.tenantId = tenantId;
      request.userId = userId;
      request.userRole = Role.Member;
      request.userPermissions = [
        Permission.MANAGE_RFIS,
        Permission.MANAGE_TASKS,
        Permission.READ_PROJECTS,
        Permission.WRITE_PROJECTS,
      ];
    });

    await app.register(projectAccessPlugin);

    // Register dummy routes for testing
    app.post("/api/v1/rfis", async (_req, reply) => {
      return reply.status(201).send({ success: true, message: "RFI created" });
    });

    app.post("/api/v1/tasks/bulk-import", async (_req, reply) => {
      return reply
        .status(201)
        .send({ success: true, message: "Tasks imported" });
    });

    app.get("/api/v1/rfis/:id", async (_req, reply) => {
      return reply.status(200).send({ success: true, message: "RFI fetched" });
    });

    app.patch("/api/v1/tasks/:id", async (_req, reply) => {
      return reply.status(200).send({ success: true, message: "Task updated" });
    });

    app.get("/api/v1/projects/:id", async (_req, reply) => {
      return reply
        .status(200)
        .send({ success: true, message: "Project fetched" });
    });

    await app.ready();
  });

  describe("Body projectId IDOR Prevention (POST /api/v1/*)", () => {
    it("blocks non-member user from creating RFI in Project Beta (returns 403)", async () => {
      // User is NOT member of projectBeta and did not create it
      (prisma.projectMember.findFirst as any).mockResolvedValue(null);
      (prisma.project.findFirst as any).mockResolvedValue(null);

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/rfis",
        payload: {
          projectId: projectBeta,
          subject: "Exploit attempt",
          question: "Can I access Project Beta?",
          dateRequired: "2026-12-01T00:00:00Z",
        },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.message).toMatch(
        /You do not have access to this project/i,
      );
    });

    it("blocks non-member user from bulk importing tasks into Project Beta (returns 403)", async () => {
      (prisma.projectMember.findFirst as any).mockResolvedValue(null);
      (prisma.project.findFirst as any).mockResolvedValue(null);

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/tasks/bulk-import",
        payload: [
          { projectId: projectBeta, title: "Malicious Task 1" },
          { projectId: projectBeta, title: "Malicious Task 2" },
        ],
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.message).toMatch(
        /You do not have access to this project/i,
      );
    });

    it("allows user assigned to Project Alpha to create RFI (returns 201)", async () => {
      // User is member of projectAlpha
      (prisma.projectMember.findFirst as any).mockResolvedValue({ id: "pm-1" });

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/rfis",
        payload: {
          projectId: projectAlpha,
          subject: "Valid RFI",
          question: "Framing schedule?",
          dateRequired: "2026-12-01T00:00:00Z",
        },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().message).toBe("RFI created");
    });
  });

  describe("Entity Wildcard IDOR Prevention (/:id Routes)", () => {
    it("detects entity type from route pattern", () => {
      expect(detectEntityType("/api/v1/rfis/:id", "/api/v1/rfis/123")).toBe(
        "rfis",
      );
      expect(
        detectEntityType(
          "/api/v1/tasks/:id/progress",
          "/api/v1/tasks/123/progress",
        ),
      ).toBe("tasks");
      expect(
        detectEntityType(
          "/api/v1/change-orders/:id",
          "/api/v1/change-orders/123",
        ),
      ).toBe("change-orders");
      expect(
        detectEntityType("/api/v1/submittals/:id", "/api/v1/submittals/123"),
      ).toBe("submittals");
      expect(
        detectEntityType("/api/v1/members/:id", "/api/v1/members/123"),
      ).toBeNull();
    });

    it("resolves entity project ID correctly and caches it", async () => {
      (prisma.rFI.findFirst as any).mockResolvedValueOnce({
        projectId: projectBeta,
      });

      const resolved = await resolveEntityProjectId(
        "rfis",
        betaRfiId,
        tenantId,
      );
      expect(resolved).toBe(projectBeta);

      // Verify cached
      const cached = await (cacheService as any)._store.get(
        `entity-proj:${tenantId}:rfis:${betaRfiId}`,
      );
      expect(cached).toBe(projectBeta);
    });

    it("blocks non-member user from reading RFI in Project Beta (returns 403)", async () => {
      // RFI belongs to Project Beta
      (prisma.rFI.findFirst as any).mockResolvedValue({
        projectId: projectBeta,
      });
      // User is NOT member of Project Beta
      (prisma.projectMember.findFirst as any).mockResolvedValue(null);
      (prisma.project.findFirst as any).mockResolvedValue(null);

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/rfis/${betaRfiId}`,
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.message).toMatch(
        /You do not have access to this project/i,
      );
    });

    it("blocks non-member user from updating Task in Project Beta (returns 403)", async () => {
      // Task belongs to Project Beta
      (prisma.task.findFirst as any).mockResolvedValue({
        projectId: projectBeta,
      });
      // User is NOT member of Project Beta
      (prisma.projectMember.findFirst as any).mockResolvedValue(null);
      (prisma.project.findFirst as any).mockResolvedValue(null);

      const res = await app.inject({
        method: "PATCH",
        url: `/api/v1/tasks/${betaTaskId}`,
        payload: { title: "Hacked title" },
      });

      expect(res.statusCode).toBe(403);
      expect(res.json().error.message).toMatch(
        /You do not have access to this project/i,
      );
    });

    it("allows user assigned to Project Alpha to read Alpha RFI (returns 200)", async () => {
      // RFI belongs to Project Alpha
      (prisma.rFI.findFirst as any).mockResolvedValue({
        projectId: projectAlpha,
      });
      // User IS member of Project Alpha
      (prisma.projectMember.findFirst as any).mockResolvedValue({
        id: "pm-alpha",
      });

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/rfis/${alphaRfiId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().message).toBe("RFI fetched");
    });

    it("lets non-existent entity pass through to route handler (doesn't block with 403)", async () => {
      const nonExistentId = "99999999-9999-9999-9999-999999999999";
      (prisma.rFI.findFirst as any).mockResolvedValue(null);

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/rfis/${nonExistentId}`,
      });

      // Route handler was reached (returns 200 dummy in this test app, real handler returns 404)
      expect(res.statusCode).toBe(200);
    });
  });

  describe("Administrative Bypass (Owner & Admin)", () => {
    it("allows Owner to access Project Beta without ProjectMember record", async () => {
      const adminApp = Fastify();
      adminApp.decorateRequest("tenantId", undefined);
      adminApp.decorateRequest("userId", undefined);
      adminApp.decorateRequest("userRole", undefined);
      adminApp.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
        req.userId = "owner-user-id";
        req.userRole = Role.Owner;
      });
      await adminApp.register(projectAccessPlugin);

      adminApp.get("/api/v1/rfis/:id", async (_req, reply) => {
        return reply
          .status(200)
          .send({ success: true, message: "Admin access granted" });
      });
      await adminApp.ready();

      const res = await adminApp.inject({
        method: "GET",
        url: `/api/v1/rfis/${betaRfiId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().message).toBe("Admin access granted");
      // Owner bypass skips project member query
      expect(prisma.projectMember.findFirst).not.toHaveBeenCalled();
    });
  });

  describe("Helper Functions & Defense-in-Depth", () => {
    it("getUserAllowedProjectIds combines memberships and created projects", async () => {
      (prisma.projectMember.findMany as any).mockResolvedValueOnce([
        { projectId: projectAlpha },
      ]);
      (prisma.project.findMany as any).mockResolvedValueOnce([
        { id: projectBeta },
      ]);

      const allowed = await getUserAllowedProjectIds(tenantId, userId);
      expect(allowed).toEqual([projectAlpha, projectBeta]);

      // Cache hit on subsequent call
      const cached = await getUserAllowedProjectIds(tenantId, userId);
      expect(cached).toEqual([projectAlpha, projectBeta]);
      expect(prisma.projectMember.findMany).toHaveBeenCalledTimes(1);
    });

    it("RFIService.getOverdueRFIs filters by allowedProjectIds for non-admin user", async () => {
      (prisma.projectMember.findMany as any).mockResolvedValueOnce([
        { projectId: projectAlpha },
      ]);
      (prisma.project.findMany as any).mockResolvedValueOnce([]);
      (prisma.rFI.findMany as any).mockResolvedValue([]);

      await RFIService.getOverdueRFIs(tenantId, userId, Role.Member);

      expect(prisma.rFI.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId,
            projectId: { in: [projectAlpha] },
          }),
        }),
      );
    });

    it("RFIService.createRFI returns FORBIDDEN if user is not member of project", async () => {
      (prisma.project.findFirst as any).mockResolvedValue({
        id: projectBeta,
        createdBy: "other-user",
      });
      (prisma.projectMember.findFirst as any).mockResolvedValue(null);

      const result = await RFIService.createRFI({
        tenantId,
        userId,
        userRole: Role.Member,
        projectId: projectBeta,
        subject: "Forbidden RFI",
        question: "Unauthorized question",
        dateRequired: "2026-12-01T00:00:00Z",
      });

      expect(result.error).toBe("FORBIDDEN");
      expect((result as any).message).toMatch(
        /You do not have access to this project/i,
      );
    });

    it("TaskService.createTask returns FORBIDDEN if user is not member of project", async () => {
      (prisma.project.findFirst as any).mockResolvedValue({
        id: projectBeta,
        createdBy: "other-user",
      });
      (prisma.projectMember.findFirst as any).mockResolvedValue(null);

      const result = await TaskService.createTask({
        tenantId,
        userId,
        userRole: Role.Member,
        projectId: projectBeta,
        title: "Forbidden Task",
      });

      expect(result.error).toBe("FORBIDDEN");
      expect(result.message).toMatch(/You do not have access to this project/i);
    });
  });
});
