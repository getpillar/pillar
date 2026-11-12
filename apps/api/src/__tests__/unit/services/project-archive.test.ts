/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getProjects,
  archiveProject,
  unarchiveProject,
} from "@/modules/projects/services/project.service.js";
import {
  projectListQuerySchema,
  updateProjectSchema,
  unarchiveProjectSchema,
} from "@/modules/projects/schemas/project.schema.js";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      project: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
        update: vi.fn(),
      },
    },
  };
});

vi.mock("@/plugins/cache.plugin.js", () => {
  return {
    cacheService: {
      generateListCacheKey: vi
        .fn()
        .mockImplementation((prefix, tenantId, params) => {
          return `${prefix}:${tenantId}:${JSON.stringify(params)}`;
        }),
      get: vi.fn().mockResolvedValue(null),
      set: vi.fn().mockResolvedValue(undefined),
      del: vi.fn().mockResolvedValue(undefined),
      invalidateByTenantAndPattern: vi.fn().mockResolvedValue(undefined),
    },
  };
});

describe("Project Archive & Unarchive Functionality (Rank 16)", () => {
  const tenantId = "tenant-archive-test";
  const projectId = "proj-12345";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("archiveProject", () => {
    it("returns NOT_FOUND when the project does not exist for the tenant", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await archiveProject(projectId, tenantId);

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.project.update).not.toHaveBeenCalled();
    });

    it("returns existing project idempotently if already archived", async () => {
      const existingArchived = {
        id: projectId,
        tenantId,
        name: "Old Warehouse",
        status: "archived",
      };
      vi.mocked(prisma.project.findFirst).mockResolvedValue(
        existingArchived as any,
      );

      const result = await archiveProject(projectId, tenantId);

      expect(result).toEqual({ data: existingArchived });
      expect(prisma.project.update).not.toHaveBeenCalled();
    });

    it("archives an active project and invalidates related caches", async () => {
      const activeProject = {
        id: projectId,
        tenantId,
        name: "Sky Tower",
        status: "active",
      };
      const archivedProject = {
        ...activeProject,
        status: "archived",
      };

      vi.mocked(prisma.project.findFirst).mockResolvedValue(
        activeProject as any,
      );
      vi.mocked(prisma.project.update).mockResolvedValue(
        archivedProject as any,
      );

      const result = await archiveProject(projectId, tenantId);

      expect(prisma.project.update).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
        data: { status: "archived" },
      });
      expect(result).toEqual({ data: archivedProject });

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
    });
  });

  describe("unarchiveProject", () => {
    it("returns NOT_FOUND when the project does not exist or is deleted", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await unarchiveProject(projectId, tenantId);

      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.project.update).not.toHaveBeenCalled();
    });

    it("returns existing project idempotently if already active / not archived", async () => {
      const activeProject = {
        id: projectId,
        tenantId,
        name: "Sky Tower",
        status: "active",
      };
      vi.mocked(prisma.project.findFirst).mockResolvedValue(
        activeProject as any,
      );

      const result = await unarchiveProject(projectId, tenantId);

      expect(result).toEqual({ data: activeProject });
      expect(prisma.project.update).not.toHaveBeenCalled();
    });

    it("restores an archived project to active status by default and invalidates caches", async () => {
      const archivedProject = {
        id: projectId,
        tenantId,
        name: "Sky Tower",
        status: "archived",
      };
      const restoredProject = {
        ...archivedProject,
        status: "active",
      };

      vi.mocked(prisma.project.findFirst).mockResolvedValue(
        archivedProject as any,
      );
      vi.mocked(prisma.project.update).mockResolvedValue(
        restoredProject as any,
      );

      const result = await unarchiveProject(projectId, tenantId);

      expect(prisma.project.update).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
        data: { status: "active" },
      });
      expect(result).toEqual({ data: restoredProject });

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
    });

    it("restores an archived project to a specific status when provided", async () => {
      const archivedProject = {
        id: projectId,
        tenantId,
        name: "Sky Tower",
        status: "archived",
      };
      const restoredProject = {
        ...archivedProject,
        status: "planning",
      };

      vi.mocked(prisma.project.findFirst).mockResolvedValue(
        archivedProject as any,
      );
      vi.mocked(prisma.project.update).mockResolvedValue(
        restoredProject as any,
      );

      const result = await unarchiveProject(projectId, tenantId, "planning");

      expect(prisma.project.update).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
        data: { status: "planning" },
      });
      expect(result).toEqual({ data: restoredProject });
    });
  });

  describe("getProjects with archive & soft-delete filtering", () => {
    it("excludes archived projects and soft-deleted projects by default", async () => {
      vi.mocked(cacheService.get).mockResolvedValue(null);
      vi.mocked(prisma.project.findMany).mockResolvedValue([]);
      vi.mocked(prisma.project.count).mockResolvedValue(0);

      await getProjects({
        tenantId,
        page: 1,
        limit: 20,
      });

      expect(prisma.project.findMany).toHaveBeenCalledWith({
        where: {
          tenantId,
          deletedAt: null,
          status: { not: "archived" },
        },
        skip: 0,
        take: 20,
        orderBy: { createdAt: "desc" },
      });
      expect(prisma.project.count).toHaveBeenCalledWith({
        where: {
          tenantId,
          deletedAt: null,
          status: { not: "archived" },
        },
      });
    });

    it("returns only archived projects when status='archived' is explicitly specified", async () => {
      vi.mocked(cacheService.get).mockResolvedValue(null);
      vi.mocked(prisma.project.findMany).mockResolvedValue([]);
      vi.mocked(prisma.project.count).mockResolvedValue(0);

      await getProjects({
        tenantId,
        status: "archived",
        page: 1,
        limit: 20,
      });

      expect(prisma.project.findMany).toHaveBeenCalledWith({
        where: {
          tenantId,
          deletedAt: null,
          status: "archived",
        },
        skip: 0,
        take: 20,
        orderBy: { createdAt: "desc" },
      });
    });

    it("includes archived projects when includeArchived=true is passed", async () => {
      vi.mocked(cacheService.get).mockResolvedValue(null);
      vi.mocked(prisma.project.findMany).mockResolvedValue([]);
      vi.mocked(prisma.project.count).mockResolvedValue(0);

      await getProjects({
        tenantId,
        includeArchived: true,
        page: 1,
        limit: 20,
      });

      expect(prisma.project.findMany).toHaveBeenCalledWith({
        where: {
          tenantId,
          deletedAt: null,
        },
        skip: 0,
        take: 20,
        orderBy: { createdAt: "desc" },
      });
    });
  });

  describe("Schema validations for archive workflows", () => {
    it("validates projectListQuerySchema with includeArchived string and boolean variants", () => {
      const parsedTrueStr = projectListQuerySchema.parse({
        includeArchived: "true",
      });
      expect(parsedTrueStr.includeArchived).toBe(true);

      const parsedTrueBool = projectListQuerySchema.parse({
        includeArchived: true,
      });
      expect(parsedTrueBool.includeArchived).toBe(true);

      const parsedFalseStr = projectListQuerySchema.parse({
        includeArchived: "false",
      });
      expect(parsedFalseStr.includeArchived).toBe(false);

      const parsedOmitted = projectListQuerySchema.parse({});
      expect(parsedOmitted.includeArchived).toBeUndefined();
    });

    it("accepts 'archived' as a valid status in updateProjectSchema", () => {
      const valid = updateProjectSchema.safeParse({ status: "archived" });
      expect(valid.success).toBe(true);
    });

    it("validates unarchiveProjectSchema targets", () => {
      const validPlanning = unarchiveProjectSchema.safeParse({
        status: "planning",
      });
      expect(validPlanning.success).toBe(true);

      const validActive = unarchiveProjectSchema.safeParse({
        status: "active",
      });
      expect(validActive.success).toBe(true);

      const invalidTarget = unarchiveProjectSchema.safeParse({
        status: "invalid_status",
      });
      expect(invalidTarget.success).toBe(false);
    });
  });
});
