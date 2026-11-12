/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getProjects,
  getProjectById,
  createProject,
  updateProject,
  deleteProject,
  getProjectDashboard,
  bulkCreateProjects,
} from "@/modules/projects/services/project.service.js";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";

vi.mock("@pillar/database", () => {
  const cascadeModel = () => ({
    updateMany: vi.fn().mockResolvedValue({ count: 0 }),
  });
  return {
    prisma: {
      project: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn(),
        createMany: vi.fn(),
      },
      task: {
        count: vi.fn(),
        updateMany: vi.fn(),
      },
      budgetItem: {
        aggregate: vi.fn(),
        updateMany: vi.fn(),
      },
      budgetTransfer: cascadeModel(),
      expense: {
        updateMany: vi.fn(),
      },
      changeOrder: {
        count: vi.fn(),
        updateMany: vi.fn(),
      },
      paymentApplication: {
        count: vi.fn(),
        updateMany: vi.fn(),
      },
      retainageRecord: {
        count: vi.fn(),
        updateMany: vi.fn(),
      },
      purchaseOrder: {
        count: vi.fn(),
        updateMany: vi.fn(),
      },
      rFI: {
        updateMany: vi.fn(),
      },
      dailyReport: {
        updateMany: vi.fn(),
      },
      permit: {
        updateMany: vi.fn(),
      },
      document: cascadeModel(),
      photo: cascadeModel(),
      inspection: cascadeModel(),
      punchListItem: cascadeModel(),
      safetyIncident: cascadeModel(),
      submittal: cascadeModel(),
      vendorInvoice: cascadeModel(),
      receivingDiscrepancy: cascadeModel(),
      projectUpdate: cascadeModel(),
      projectContact: cascadeModel(),
      weatherDelay: cascadeModel(),
      projectMember: cascadeModel(),
      meetingMinutes: cascadeModel(),
      scheduleBaseline: cascadeModel(),
      fipChecklist: cascadeModel(),
      utilityLocate: cascadeModel(),
      siteLogisticsPlan: cascadeModel(),
      concretePour: cascadeModel(),
      bimModel: cascadeModel(),
      timecard: cascadeModel(),
      shiftAssignment: cascadeModel(),
      perDiemRecord: cascadeModel(),
      lienWaiver: cascadeModel(),
      ownerWeeklyReport: cascadeModel(),
      toolBoxTalk: cascadeModel(),
      $transaction: vi
        .fn()
        .mockImplementation(async (callback: (tx: any) => Promise<unknown>) => {
          return callback(prisma);
        }),
    },
  };
});

vi.mock("@/plugins/cache.plugin.js", () => {
  return {
    cacheService: {
      generateListCacheKey: vi
        .fn()
        .mockReturnValue("projects:tenant-1:list:hash"),
      get: vi.fn().mockResolvedValue(null),
      set: vi.fn().mockResolvedValue(undefined),
      del: vi.fn().mockResolvedValue(undefined),
      invalidateByTenantAndPattern: vi.fn().mockResolvedValue(undefined),
    },
  };
});

describe("Project Service (Task M-4: updateProject & Core Operations)", () => {
  const tenantId = "tenant-proj-100";
  const userId = "user-pm-1";
  const projectId = "proj-uuid-123";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("updateProject", () => {
    it("returns NOT_FOUND when the project does not exist for the tenant", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await updateProject(projectId, tenantId, {
        name: "Renamed Project",
      });

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.project.update).not.toHaveBeenCalled();
    });

    it("returns NOT_FOUND when the project is soft-deleted", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await updateProject(projectId, tenantId, {
        status: "active",
      });

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.project.update).not.toHaveBeenCalled();
    });

    it("successfully updates project, invalidates caches, and returns data", async () => {
      const existing = {
        id: projectId,
        tenantId,
        name: "Original Name",
        deletedAt: null,
      };
      vi.mocked(prisma.project.findFirst).mockResolvedValue(existing as any);

      const updated = {
        ...existing,
        name: "Updated Tower Phase 2",
        status: "active",
        startDate: new Date("2026-09-01"),
        estimatedEnd: new Date("2027-12-31"),
      };
      vi.mocked(prisma.project.update).mockResolvedValue(updated as any);

      const result = await updateProject(projectId, tenantId, {
        name: "Updated Tower Phase 2",
        status: "active",
        startDate: "2026-09-01",
        estimatedEnd: "2027-12-31",
      });

      expect(prisma.project.update).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
        data: expect.objectContaining({
          name: "Updated Tower Phase 2",
          status: "active",
          startDate: new Date("2026-09-01"),
          estimatedEnd: new Date("2027-12-31"),
        }),
      });

      expect(cacheService.del).toHaveBeenCalledWith(
        `project:${tenantId}:${projectId}`,
      );
      expect(cacheService.del).toHaveBeenCalledWith(
        `tenant:${tenantId}:project:${projectId}`,
      );
      expect(cacheService.del).toHaveBeenCalledWith(
        `tenant:${tenantId}:project:${projectId}:dashboard`,
      );
      expect(cacheService.del).toHaveBeenCalledWith(
        `tenant:${tenantId}:project:${projectId}:health`,
      );
      expect(cacheService.invalidateByTenantAndPattern).toHaveBeenCalledWith(
        tenantId,
        `projects:${tenantId}:*`,
      );
      expect(cacheService.invalidateByTenantAndPattern).toHaveBeenCalledWith(
        tenantId,
        `dashboard:*:${tenantId}:*`,
      );

      expect(result).toEqual({ data: updated });
    });

    it("returns INVALID_DATE_RANGE when updated estimatedEnd is before existing startDate", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
        name: "Test",
        startDate: new Date("2026-09-01"),
        estimatedEnd: new Date("2027-12-31"),
        deletedAt: null,
      } as any);

      const result = await updateProject(projectId, tenantId, {
        estimatedEnd: "2026-08-01",
      });

      expect(result).toEqual({
        error: "INVALID_DATE_RANGE",
        message: "Estimated end date cannot be earlier than start date",
      });
      expect(prisma.project.update).not.toHaveBeenCalled();
    });

    it("propagates unexpected database errors without swallowing them into null", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
        name: "Test",
        deletedAt: null,
      } as any);

      const dbError = new Error("Database connection pool exhausted");
      vi.mocked(prisma.project.update).mockRejectedValue(dbError);

      await expect(
        updateProject(projectId, tenantId, { name: "New Name" }),
      ).rejects.toThrow("Database connection pool exhausted");
    });
  });

  describe("getProjectById", () => {
    it("returns cached project if present in cache", async () => {
      const cached = { id: projectId, name: "Cached Project" };
      vi.mocked(cacheService.get).mockResolvedValue(cached);

      const result = await getProjectById(projectId, tenantId);

      expect(result).toEqual(cached);
      expect(prisma.project.findFirst).not.toHaveBeenCalled();
    });

    it("queries database with deletedAt: null and sets cache on cache miss", async () => {
      vi.mocked(cacheService.get).mockResolvedValue(null);
      const dbProject = {
        id: projectId,
        name: "DB Project",
        tasks: [],
        _count: { tasks: 0, documents: 0, permits: 0 },
      };
      vi.mocked(prisma.project.findFirst).mockResolvedValue(dbProject as any);

      const result = await getProjectById(projectId, tenantId);

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
        include: expect.objectContaining({
          _count: {
            select: {
              tasks: { where: { deletedAt: null } },
              documents: { where: { deletedAt: null } },
              permits: { where: { deletedAt: null } },
            },
          },
        }),
      });
      expect(cacheService.set).toHaveBeenCalledWith(
        `project:${tenantId}:${projectId}`,
        dbProject,
      );
      expect(result).toEqual(dbProject);
    });
  });

  describe("getProjects", () => {
    it("returns paginated list of projects with metadata", async () => {
      vi.mocked(cacheService.get).mockResolvedValue(null);
      const mockProjects = [{ id: "p1", name: "Project 1" }];
      vi.mocked(prisma.project.findMany).mockResolvedValue(mockProjects as any);
      vi.mocked(prisma.project.count).mockResolvedValue(1);

      const result = await getProjects({
        tenantId,
        page: 1,
        limit: 10,
        status: "active",
        search: "tower",
      });

      expect(result).toEqual({
        items: mockProjects,
        meta: {
          page: 1,
          limit: 10,
          total: 1,
          totalPages: 1,
        },
      });
      expect(cacheService.set).toHaveBeenCalled();
    });
  });

  describe("createProject", () => {
    it("creates a new project and invalidates list cache", async () => {
      const created = {
        id: "new-proj",
        name: "New Building",
        tenantId,
        createdBy: userId,
      };
      vi.mocked(prisma.project.create).mockResolvedValue(created as any);

      const result = await createProject({
        tenantId,
        userId,
        name: "New Building",
        startDate: "2026-09-01",
        estimatedEnd: "2027-09-01",
      });

      expect(prisma.project.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          name: "New Building",
          tenantId,
          createdBy: userId,
          startDate: new Date("2026-09-01"),
          estimatedEnd: new Date("2027-09-01"),
        }),
      });
      expect(cacheService.invalidateByTenantAndPattern).toHaveBeenCalledWith(
        tenantId,
        `projects:${tenantId}:*`,
      );
      expect(result).toEqual(created);
    });

    it("throws INVALID_DATE_RANGE when estimatedEnd is earlier than startDate", async () => {
      await expect(
        createProject({
          tenantId,
          userId,
          name: "Invalid Timeline",
          startDate: "2026-10-01",
          estimatedEnd: "2026-09-01",
        }),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_DATE_RANGE",
      });
      expect(prisma.project.create).not.toHaveBeenCalled();
    });
  });

  describe("deleteProject", () => {
    it("returns NOT_FOUND when project does not exist", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await deleteProject("missing-id", tenantId);
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("returns ACTIVE_FINANCIAL_OBLIGATIONS when active pay apps or retainage exist", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
      } as any);
      vi.mocked(prisma.paymentApplication.count).mockResolvedValue(1);
      vi.mocked(prisma.retainageRecord.count).mockResolvedValue(0);
      vi.mocked(prisma.changeOrder.count).mockResolvedValue(0);
      vi.mocked(prisma.purchaseOrder.count).mockResolvedValue(0);

      const result = await deleteProject(projectId, tenantId);
      expect(result).toEqual({
        error: "ACTIVE_FINANCIAL_OBLIGATIONS",
        message: expect.stringContaining("payment applications"),
      });
    });

    it("soft-deletes project and cascading children when safe", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
      } as any);
      vi.mocked(prisma.paymentApplication.count).mockResolvedValue(0);
      vi.mocked(prisma.retainageRecord.count).mockResolvedValue(0);
      vi.mocked(prisma.changeOrder.count).mockResolvedValue(0);
      vi.mocked(prisma.purchaseOrder.count).mockResolvedValue(0);

      const result = await deleteProject(projectId, tenantId);

      expect(result).toEqual({ data: true });
      expect(cacheService.del).toHaveBeenCalledWith(
        `project:${tenantId}:${projectId}`,
      );
      expect(cacheService.del).toHaveBeenCalledWith(
        `tenant:${tenantId}:project:${projectId}`,
      );
      expect(cacheService.del).toHaveBeenCalledWith(
        `tenant:${tenantId}:project:${projectId}:health`,
      );
    });
  });

  describe("getProjectDashboard", () => {
    it("calculates progress and budget metrics while filtering soft-deleted rows", async () => {
      vi.mocked(cacheService.get).mockResolvedValue(null);
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        name: "Sample Project",
        status: "active",
        budget: 100000,
      } as any);
      vi.mocked(prisma.task.count)
        .mockResolvedValueOnce(10) // totalTasks
        .mockResolvedValueOnce(5); // completedTasks
      vi.mocked(prisma.budgetItem.aggregate).mockResolvedValue({
        _sum: {
          actualCost: 35000 as any,
          estimatedCost: 95000 as any,
        },
      } as any);

      const summary = await getProjectDashboard(projectId, tenantId);

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
      });
      expect(prisma.task.count).toHaveBeenCalledWith({
        where: { projectId, tenantId, deletedAt: null },
      });
      expect(prisma.budgetItem.aggregate).toHaveBeenCalledWith({
        where: { projectId, tenantId, deletedAt: null },
        _sum: { estimatedCost: true, actualCost: true },
      });
      expect(summary).toEqual({
        id: projectId,
        name: "Sample Project",
        status: "active",
        progress: 50,
        budgetSpent: 35000,
        budgetTotal: 95000,
        tasksCompleted: 5,
        tasksTotal: 10,
      });
    });
  });

  describe("bulkCreateProjects", () => {
    it("creates multiple projects with all validated fields and lead member inside a transaction", async () => {
      vi.mocked(prisma.project.create)
        .mockResolvedValueOnce({ id: "p-1", name: "Project A" } as any)
        .mockResolvedValueOnce({ id: "p-2", name: "Project B" } as any);

      const result = await bulkCreateProjects(tenantId, userId, [
        {
          name: "Project A",
          projectType: "commercial",
          city: "Austin",
          state: "TX",
          budget: 500000,
          currency: "USD",
          startDate: "2026-09-01",
          estimatedEnd: "2027-06-01",
        },
        { name: "Project B" },
      ]);

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.project.create).toHaveBeenNthCalledWith(1, {
        data: expect.objectContaining({
          name: "Project A",
          tenantId,
          createdBy: userId,
          projectType: "commercial",
          city: "Austin",
          state: "TX",
          budget: 500000,
          currency: "USD",
          startDate: new Date("2026-09-01"),
          estimatedEnd: new Date("2027-06-01"),
          members: { create: { userId, role: "lead" } },
        }),
      });
      expect(cacheService.invalidateByTenantAndPattern).toHaveBeenCalledWith(
        tenantId,
        `projects:${tenantId}:*`,
      );
      expect(result).toEqual({ count: 2 });
    });

    it("rejects batch when any project has estimatedEnd earlier than startDate", async () => {
      await expect(
        bulkCreateProjects(tenantId, userId, [
          {
            name: "Bad Dates",
            startDate: "2026-10-01",
            estimatedEnd: "2026-09-01",
          },
        ]),
      ).rejects.toMatchObject({
        statusCode: 400,
        code: "INVALID_DATE_RANGE",
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });
});
