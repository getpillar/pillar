/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify, { FastifyInstance } from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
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
import * as ProjectService from "@/modules/projects/services/project.service.js";
import * as ExpenseService from "@/modules/budget/services/expense.service.js";
import * as CheckRunService from "@/modules/finance/services/check-run.service.js";
import * as AnalyticsService from "@/modules/analytics/services/analytics.service.js";
import * as EvmService from "@/modules/analytics/services/evm.service.js";
import * as BottleneckService from "@/modules/documents/services/document-approval-bottleneck.service.js";
import { checkRunRoutes } from "@/modules/finance/routes/check-run.routes.js";
import { clientPortalRoutes } from "@/modules/portals/routes/client-portal.routes.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    projectMember: { findFirst: vi.fn(), findMany: vi.fn() },
    project: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn() },
    task: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      groupBy: vi.fn(),
      count: vi.fn(),
    },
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
    documentVersion: { findFirst: vi.fn() },
    documentApproval: { findFirst: vi.fn(), findMany: vi.fn() },
    blueprintPin: { findFirst: vi.fn() },
    expense: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      aggregate: vi.fn(),
      groupBy: vi.fn(),
    },
    budgetItem: { findFirst: vi.fn(), findMany: vi.fn(), groupBy: vi.fn() },
    lienWaiver: { findFirst: vi.fn() },
    retainageRecord: { findFirst: vi.fn(), findMany: vi.fn() },
    retainageRelease: { findMany: vi.fn() },
    perDiemRecord: { findMany: vi.fn() },
    checkRun: { findFirst: vi.fn(), findMany: vi.fn() },
    bimModel: { findFirst: vi.fn() },
    fuelLog: { findFirst: vi.fn() },
    mileageLog: { findFirst: vi.fn() },
    toolBoxTalk: { findFirst: vi.fn() },
    insuranceCertificate: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    intelligenceCard: { findFirst: vi.fn() },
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
      generateListCacheKey: vi
        .fn()
        .mockImplementation(
          (entity: string, tId: string, params: Record<string, unknown>) =>
            `${entity}:${tId}:list:${JSON.stringify(params)}`,
        ),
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

  describe("SEC-07: Portfolio, Budget, Expenses, CheckRuns, Documents & Client Portal Scoping", () => {
    it("ProjectService.getProjects filters by allowedProjectIds and partitions cache by user scope", async () => {
      // 1. Admin fetches and caches full tenant list
      (prisma.project.findMany as any).mockResolvedValueOnce([
        { id: projectAlpha, name: "Alpha" },
        { id: projectBeta, name: "Beta" },
      ]);
      (prisma.project.count as any).mockResolvedValueOnce(2);

      const adminRes: any = await ProjectService.getProjects({
        tenantId,
        page: 1,
        limit: 20,
        userId: "admin-1",
        userRole: Role.Admin,
      });
      expect(adminRes.items).toHaveLength(2);

      // 2. Restricted Member MUST NOT hit admin cache and receives only projectAlpha
      (prisma.projectMember.findMany as any).mockResolvedValueOnce([
        { projectId: projectAlpha },
      ]);
      (prisma.project.findMany as any)
        .mockResolvedValueOnce([]) // createdProjects lookup
        .mockResolvedValueOnce([{ id: projectAlpha, name: "Alpha" }]);
      (prisma.project.count as any).mockResolvedValueOnce(1);

      const memberRes: any = await ProjectService.getProjects({
        tenantId,
        page: 1,
        limit: 20,
        userId,
        userRole: Role.Member,
      });
      expect(memberRes.items).toHaveLength(1);
      expect(memberRes.items[0].id).toBe(projectAlpha);
      expect(prisma.project.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId,
            id: { in: [projectAlpha] },
          }),
        }),
      );
    });

    it("ExpenseService.getExpenses filters both items and totals by allowedProjectIds for restricted users", async () => {
      (prisma.projectMember.findMany as any).mockResolvedValueOnce([
        { projectId: projectAlpha },
      ]);
      (prisma.project.findMany as any).mockResolvedValueOnce([]);
      (prisma.expense.findMany as any).mockResolvedValueOnce([]);
      (prisma.expense.count as any).mockResolvedValueOnce(0);
      (prisma.expense.aggregate as any).mockResolvedValueOnce({
        _sum: { amount: 500 },
        _count: 1,
      });

      await ExpenseService.getExpenses(
        undefined,
        tenantId,
        { page: 1, limit: 20 },
        { userId, userRole: Role.Member },
      );

      expect(prisma.expense.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId,
            projectId: { in: [projectAlpha] },
          }),
        }),
      );
      expect(prisma.expense.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId,
            projectId: { in: [projectAlpha] },
          }),
        }),
      );
    });

    it("projectAccessPlugin blocks IDOR by :id on /expenses/:id, /budget/:id, and :documentId routes", async () => {
      const idApp = Fastify();
      idApp.decorateRequest("tenantId", undefined);
      idApp.decorateRequest("userId", undefined);
      idApp.decorateRequest("userRole", undefined);
      idApp.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
        req.userId = userId;
        req.userRole = Role.Manager;
      });
      await idApp.register(projectAccessPlugin);

      idApp.get("/api/v1/expenses/:id", async () => ({ ok: true }));
      idApp.get("/api/v1/budget/:id", async () => ({ ok: true }));
      idApp.get(
        "/api/v1/document-versions/documents/:documentId",
        async () => ({
          ok: true,
        }),
      );
      idApp.get(
        "/api/v1/revision-overlay/documents/:documentId/compare",
        async () => ({
          ok: true,
        }),
      );
      await idApp.ready();

      const expenseId = "44444444-4444-4444-4444-444444444444";
      const budgetItemId = "55555555-5555-5555-5555-555555555555";
      const documentId = "66666666-6666-6666-6666-666666666666";

      (prisma.projectMember.findFirst as any).mockResolvedValue(null);
      (prisma.project.findFirst as any).mockResolvedValue(null);
      (prisma.expense.findFirst as any).mockResolvedValueOnce({
        projectId: projectBeta,
      });
      (prisma.budgetItem.findFirst as any).mockResolvedValueOnce({
        projectId: projectBeta,
      });
      (prisma.document.findFirst as any).mockResolvedValue({
        projectId: projectBeta,
      });

      const expRes = await idApp.inject({
        method: "GET",
        url: `/api/v1/expenses/${expenseId}`,
      });
      expect(expRes.statusCode).toBe(403);

      const budRes = await idApp.inject({
        method: "GET",
        url: `/api/v1/budget/${budgetItemId}`,
      });
      expect(budRes.statusCode).toBe(403);

      const docVerRes = await idApp.inject({
        method: "GET",
        url: `/api/v1/document-versions/documents/${documentId}`,
      });
      expect(docVerRes.statusCode).toBe(403);

      const revRes = await idApp.inject({
        method: "GET",
        url: `/api/v1/revision-overlay/documents/${documentId}/compare`,
      });
      expect(revRes.statusCode).toBe(403);
    });

    it("enforces project ACLs on /api/v1/client/projects/:projectId/* while keeping /view/:token public", async () => {
      const portalApp = Fastify();
      portalApp.setValidatorCompiler(validatorCompiler);
      portalApp.setSerializerCompiler(serializerCompiler);
      let role = Role.Manager;
      portalApp.decorateRequest("tenantId", undefined);
      portalApp.decorateRequest("userId", undefined);
      portalApp.decorateRequest("userRole", undefined);
      portalApp.decorateRequest("userPermissions", undefined);
      portalApp.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
        req.userId = userId;
        req.userRole = role;
      });
      await portalApp.register(projectAccessPlugin);
      await portalApp.register(clientPortalRoutes, {
        prefix: "/api/v1/client",
      });
      await portalApp.ready();

      (prisma.projectMember.findFirst as any).mockResolvedValue(null);
      (prisma.project.findFirst as any).mockResolvedValue(null);

      for (const action of ["enable", "disable", "regenerate"]) {
        const res = await portalApp.inject({
          method: "POST",
          url: `/api/v1/client/projects/${projectBeta}/${action}`,
        });
        expect(res.statusCode).toBe(403);
      }

      // Public client view route stays exempt from projectAccessPlugin
      (prisma.project.findFirst as any).mockResolvedValueOnce(null);
      const viewRes = await portalApp.inject({
        method: "GET",
        url: "/api/v1/client/view/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      });
      expect(viewRes.statusCode).not.toBe(403);
      role = Role.Manager;
    });

    it("CheckRun routes reject Members/Viewers with 403 and CheckRunService scopes payables/runs for Managers", async () => {
      const crApp = Fastify();
      crApp.setValidatorCompiler(validatorCompiler);
      crApp.setSerializerCompiler(serializerCompiler);
      let role = Role.Member;
      crApp.decorateRequest("tenantId", undefined);
      crApp.decorateRequest("userId", undefined);
      crApp.decorateRequest("userRole", undefined);
      crApp.decorate(
        "requireIdempotency",
        vi.fn(async () => {}),
      );
      crApp.addHook("onRequest", async (req) => {
        req.tenantId = tenantId;
        req.userId = userId;
        req.userRole = role;
      });
      await crApp.register(checkRunRoutes, { prefix: "/api/v1/check-runs" });
      await crApp.ready();

      for (const path of [
        "/api/v1/check-runs",
        "/api/v1/check-runs/pending-payables",
        `/api/v1/check-runs/${alphaRfiId}`,
      ]) {
        role = Role.Member;
        expect(
          (await crApp.inject({ method: "GET", url: path })).statusCode,
        ).toBe(403);
        role = Role.Viewer;
        expect(
          (await crApp.inject({ method: "GET", url: path })).statusCode,
        ).toBe(403);
      }

      // CheckRunService.getPendingPayables filters to allowedProjectIds for Manager
      (prisma.projectMember.findMany as any).mockResolvedValueOnce([
        { projectId: projectAlpha },
      ]);
      (prisma.project.findMany as any).mockResolvedValueOnce([]);
      (prisma.perDiemRecord.findMany as any).mockResolvedValueOnce([]);
      (prisma.retainageRelease.findMany as any).mockResolvedValueOnce([]);

      await CheckRunService.getPendingPayables(tenantId, {
        userId,
        userRole: Role.Manager,
      });

      expect(prisma.perDiemRecord.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: { in: [projectAlpha] },
          }),
        }),
      );
      expect(prisma.retainageRelease.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            retainageRecord: expect.objectContaining({
              projectId: { in: [projectAlpha] },
            }),
          }),
        }),
      );

      // CheckRunService.getCheckRunById forbids Manager if run contains expense from unassigned projectBeta
      (prisma.checkRun.findFirst as any).mockResolvedValueOnce({
        id: "cr-1",
        createdBy: "owner-1",
        items: [{ sourceType: "expense", sourceId: "exp-beta" }],
      });
      (prisma.projectMember.findMany as any).mockResolvedValueOnce([
        { projectId: projectAlpha },
      ]);
      (prisma.project.findMany as any).mockResolvedValueOnce([]);
      (prisma.expense.findMany as any).mockResolvedValueOnce([
        { id: "exp-beta", projectId: projectBeta },
      ]);

      const runRes = await CheckRunService.getCheckRunById("cr-1", tenantId, {
        userId,
        userRole: Role.Manager,
      });
      expect(runRes.error).toBe("FORBIDDEN");
    });

    it("AnalyticsService, EvmService, and BottleneckService filter strictly by allowedProjectIds", async () => {
      (prisma.projectMember.findMany as any).mockResolvedValue([
        { projectId: projectAlpha },
      ]);
      (prisma.project.findMany as any).mockResolvedValue([]);
      (prisma.budgetItem.groupBy as any).mockResolvedValue([]);
      (prisma.task.groupBy as any).mockResolvedValue([]);
      (prisma.expense.groupBy as any).mockResolvedValue([]);
      (prisma.expense.findMany as any).mockResolvedValue([]);
      (prisma.task.count as any).mockResolvedValue(0);
      (prisma.rFI.findMany as any).mockResolvedValue([]);
      (prisma.safetyIncident.findMany as any).mockResolvedValue([]);
      (prisma.documentApproval.findMany as any).mockResolvedValue([]);

      await AnalyticsService.getAnalyticsSummary(tenantId, {
        userId,
        userRole: Role.Manager,
      });
      expect(prisma.budgetItem.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: { in: [projectAlpha] },
          }),
        }),
      );

      await EvmService.getPortfolioEVMMetrics(tenantId, {
        userId,
        userRole: Role.Manager,
      });
      expect(prisma.project.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: { in: [projectAlpha] },
          }),
        }),
      );

      await BottleneckService.getDocumentApprovalBottleneckSummary(
        tenantId,
        undefined,
        { userId, userRole: Role.Manager },
      );
      expect(prisma.documentApproval.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            document: { projectId: { in: [projectAlpha] }, deletedAt: null },
          }),
        }),
      );
    });
  });
});
