/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { searchService } from "@/modules/search/services/search.service.js";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { Role } from "@pillar/shared";

vi.mock("@pillar/database", () => ({
  prisma: {
    projectMember: { findMany: vi.fn() },
    project: { findMany: vi.fn() },
    task: { findMany: vi.fn() },
    user: { findMany: vi.fn() },
    rFI: { findMany: vi.fn() },
    submittal: { findMany: vi.fn() },
    document: { findMany: vi.fn() },
    changeOrder: { findMany: vi.fn() },
    purchaseOrder: { findMany: vi.fn() },
    vendor: { findMany: vi.fn() },
    subcontractor: { findMany: vi.fn() },
    equipment: { findMany: vi.fn() },
    dailyReport: { findMany: vi.fn() },
  },
}));

vi.mock("@/plugins/cache.plugin.js", () => {
  const store = new Map<string, string>();
  return {
    cacheService: {
      get: vi.fn().mockImplementation(async (key: string) => {
        const item = store.get(key);
        return item ? JSON.parse(item) : null;
      }),
      set: vi.fn().mockImplementation(async (key: string, value: any) => {
        store.set(key, JSON.stringify(value));
      }),
      del: vi.fn().mockImplementation(async (key: string) => {
        store.delete(key);
      }),
      invalidateByTenantAndPattern: vi.fn().mockImplementation(async () => {
        store.clear();
      }),
      generateListCacheKey: vi
        .fn()
        .mockImplementation((prefix: string, tenantId: string, params: any) => {
          return `${prefix}:${tenantId}:${params.q}:${params.type}:${params.limit}:${params.userScope}`;
        }),
      _store: store,
    },
  };
});

describe("Global Search Security — Project Isolation & Cache Partitioning", () => {
  const tenantId = "tenant-sec-100";
  const projectA = "proj-aaa-111";
  const projectB = "proj-bbb-222";

  beforeEach(() => {
    vi.clearAllMocks();
    (cacheService as any)._store.clear();

    // Default empty returns
    (prisma.projectMember.findMany as any).mockResolvedValue([]);
    (prisma.project.findMany as any).mockResolvedValue([]);
    (prisma.task.findMany as any).mockResolvedValue([]);
    (prisma.user.findMany as any).mockResolvedValue([]);
    (prisma.rFI.findMany as any).mockResolvedValue([]);
    (prisma.submittal.findMany as any).mockResolvedValue([]);
    (prisma.document.findMany as any).mockResolvedValue([]);
    (prisma.changeOrder.findMany as any).mockResolvedValue([]);
    (prisma.purchaseOrder.findMany as any).mockResolvedValue([]);
    (prisma.vendor.findMany as any).mockResolvedValue([]);
    (prisma.subcontractor.findMany as any).mockResolvedValue([]);
    (prisma.equipment.findMany as any).mockResolvedValue([]);
    (prisma.dailyReport.findMany as any).mockResolvedValue([]);
  });

  describe("Non-Admin User Project Isolation", () => {
    it("restricts search queries to the user's assigned projects", async () => {
      const userId = "user-member-001";

      // User is only a member of Project A
      (prisma.projectMember.findMany as any).mockResolvedValueOnce([
        { projectId: projectA },
      ]);
      (prisma.project.findMany as any).mockResolvedValueOnce([]); // no created projects

      await searchService.globalSearch("concrete", tenantId, {
        userId,
        userRole: Role.Member,
      });

      // Verify project memberships were resolved
      expect(prisma.projectMember.findMany).toHaveBeenCalledWith({
        where: {
          userId,
          tenantId,
          deletedAt: null,
        },
        select: { projectId: true },
      });

      // Verify project model query is scoped by id in allowedProjectIds
      expect(prisma.project.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId,
            id: { in: [projectA] },
          }),
        }),
      );

      // Verify task query is scoped by projectId in allowedProjectIds
      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId,
            projectId: { in: [projectA] },
          }),
        }),
      );

      // Verify rfi query is scoped by projectId in allowedProjectIds
      expect(prisma.rFI.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId,
            projectId: { in: [projectA] },
          }),
        }),
      );

      // Verify changeOrder query is scoped by projectId in allowedProjectIds
      expect(prisma.changeOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId,
            projectId: { in: [projectA] },
          }),
        }),
      );

      // Verify purchaseOrder query is scoped by projectId in allowedProjectIds
      expect(prisma.purchaseOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId,
            projectId: { in: [projectA] },
          }),
        }),
      );

      // Verify document query allows null projectId (tenant doc) or allowed project
      expect(prisma.document.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId,
            AND: expect.arrayContaining([
              {
                OR: [{ projectId: null }, { projectId: { in: [projectA] } }],
              },
            ]),
          }),
        }),
      );
    });

    it("includes projects created by the user in allowed project scope", async () => {
      const userId = "user-pm-002";

      // Member of Project A, but created Project B
      (prisma.projectMember.findMany as any).mockResolvedValueOnce([
        { projectId: projectA },
      ]);
      (prisma.project.findMany as any).mockResolvedValueOnce([
        { id: projectB },
      ]);

      await searchService.globalSearch("steel", tenantId, {
        userId,
        userRole: Role.Manager,
      });

      // Verify tasks query includes both projectA and projectB
      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId: { in: expect.arrayContaining([projectA, projectB]) },
          }),
        }),
      );
    });

    it("immediately returns empty results for project entities if user has zero project access", async () => {
      const userId = "user-unassigned-003";

      // User has no project memberships and created no projects
      (prisma.projectMember.findMany as any).mockResolvedValueOnce([]);
      (prisma.project.findMany as any).mockResolvedValueOnce([]);

      const result = await searchService.globalSearch("scaffold", tenantId, {
        userId,
        userRole: Role.Viewer,
      });

      // Project-scoped database queries should NOT be executed
      expect(prisma.task.findMany).not.toHaveBeenCalled();
      expect(prisma.rFI.findMany).not.toHaveBeenCalled();
      expect(prisma.submittal.findMany).not.toHaveBeenCalled();
      expect(prisma.changeOrder.findMany).not.toHaveBeenCalled();
      expect(prisma.purchaseOrder.findMany).not.toHaveBeenCalled();
      expect(prisma.dailyReport.findMany).not.toHaveBeenCalled();

      // Project-scoped results are empty
      expect(result.results.projects).toEqual([]);
      expect(result.results.tasks).toEqual([]);
      expect(result.results.rfis).toEqual([]);
      expect(result.results.changeOrders).toEqual([]);

      // Documents query runs only for tenant-level documents (projectId: null)
      expect(prisma.document.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([{ projectId: null }]),
          }),
        }),
      );
    });
  });

  describe("Admin / Owner Tenant-Wide Search", () => {
    it("allows Role.Admin to search all projects without project filters", async () => {
      const adminId = "admin-user-999";

      await searchService.globalSearch("HVAC", tenantId, {
        userId: adminId,
        userRole: Role.Admin,
      });

      // Does not query project memberships
      expect(prisma.projectMember.findMany).not.toHaveBeenCalled();

      // Queries run without projectId scoping
      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.not.objectContaining({
            projectId: expect.anything(),
          }),
        }),
      );

      expect(prisma.rFI.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.not.objectContaining({
            projectId: expect.anything(),
          }),
        }),
      );
    });

    it("allows Role.Owner to search all projects without project filters", async () => {
      const ownerId = "owner-user-001";

      await searchService.globalSearch("plumbing", tenantId, {
        userId: ownerId,
        userRole: Role.Owner,
      });

      expect(prisma.projectMember.findMany).not.toHaveBeenCalled();
      expect(prisma.changeOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.not.objectContaining({
            projectId: expect.anything(),
          }),
        }),
      );
    });
  });

  describe("Cache Partitioning & Prevention of Cache Poisoning", () => {
    it("partitions cache key by user identity for non-admin callers", async () => {
      const userAlice = "user-alice";
      const userBob = "user-bob";

      (prisma.projectMember.findMany as any).mockResolvedValue([]);
      (prisma.project.findMany as any).mockResolvedValue([]);

      await searchService.globalSearch("crane", tenantId, {
        userId: userAlice,
        userRole: Role.Member,
      });

      await searchService.globalSearch("crane", tenantId, {
        userId: userBob,
        userRole: Role.Member,
      });

      expect(cacheService.generateListCacheKey).toHaveBeenCalledWith(
        "search",
        tenantId,
        expect.objectContaining({
          q: "crane",
          userScope: userAlice,
        }),
      );

      expect(cacheService.generateListCacheKey).toHaveBeenCalledWith(
        "search",
        tenantId,
        expect.objectContaining({
          q: "crane",
          userScope: userBob,
        }),
      );
    });

    it("partitions cache between Admin and non-admin to prevent leaking admin results", async () => {
      const adminId = "admin-chief";
      const memberId = "member-restricted";

      // 1. Admin searches and caches unrestricted results
      (prisma.project.findMany as any).mockResolvedValue([
        {
          id: projectB,
          name: "Confidential Project B",
          description: "Top secret",
          status: "active",
          city: "New York",
          state: "NY",
        },
      ]);

      const adminResults = await searchService.globalSearch(
        "secret",
        tenantId,
        {
          userId: adminId,
          userRole: Role.Admin,
        },
      );

      expect(cacheService.generateListCacheKey).toHaveBeenCalledWith(
        "search",
        tenantId,
        expect.objectContaining({
          q: "secret",
          userScope: "admin",
        }),
      );
      expect(adminResults.results.projects.length).toBe(1);

      // 2. Member searches for the same query "secret"
      // Member is only assigned to Project A
      (prisma.projectMember.findMany as any).mockResolvedValueOnce([
        { projectId: projectA },
      ]);
      (prisma.project.findMany as any).mockResolvedValueOnce([]); // created
      (prisma.project.findMany as any).mockResolvedValueOnce([]); // search result for projectA

      const memberResults = await searchService.globalSearch(
        "secret",
        tenantId,
        {
          userId: memberId,
          userRole: Role.Member,
        },
      );

      // Member must have generated a key with their own userScope
      expect(cacheService.generateListCacheKey).toHaveBeenCalledWith(
        "search",
        tenantId,
        expect.objectContaining({
          q: "secret",
          userScope: memberId,
        }),
      );

      // Member did NOT get Admin's cached Confidential Project B!
      expect(memberResults.results.projects).toEqual([]);
    });
  });
});
