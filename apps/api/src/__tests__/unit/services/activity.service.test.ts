import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getProjectActivity,
  getRecentTenantActivity,
  getEntityActivity,
  getActivityStats,
} from "@/modules/projects/services/activity.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
    },
    activityLog: {
      findMany: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
    },
    user: {
      findMany: vi.fn(),
    },
  },
}));

describe("Activity Service", () => {
  const tenantId = "tenant-act-1";
  const projectId = "proj-act-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getProjectActivity", () => {
    it("returns NOT_FOUND when project does not exist or is soft-deleted", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await getProjectActivity({ projectId, tenantId });

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
        select: { id: true },
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.activityLog.findMany).not.toHaveBeenCalled();
    });

    it("filters deletedAt: null and returns paginated items with meta", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);
      vi.mocked(prisma.activityLog.findMany).mockResolvedValue([
        {
          id: "act-1",
          action: "created",
          entityType: "task",
          changes: {},
          metadata: {},
        },
      ] as unknown as Awaited<ReturnType<typeof prisma.activityLog.findMany>>);
      vi.mocked(prisma.activityLog.count).mockResolvedValue(25);

      const result = await getProjectActivity({
        projectId,
        tenantId,
        page: "2",
        limit: "10",
      });

      expect(prisma.activityLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { projectId, tenantId, deletedAt: null },
          skip: 10,
          take: 10,
        }),
      );
      expect(result).toMatchObject({
        data: {
          items: [{ id: "act-1" }],
          meta: { page: 2, limit: 10, total: 25, totalPages: 3 },
        },
      });
    });
  });

  describe("getRecentTenantActivity", () => {
    it("filters deletedAt: null and returns paginated results", async () => {
      vi.mocked(prisma.activityLog.findMany).mockResolvedValue([
        {
          id: "act-2",
          action: "updated",
          entityType: "project",
          entityName: "Tower",
          changes: { status: { old: "planning", new: "active" } },
        },
      ] as unknown as Awaited<ReturnType<typeof prisma.activityLog.findMany>>);
      vi.mocked(prisma.activityLog.count).mockResolvedValue(1);

      const result = await getRecentTenantActivity(tenantId, {
        page: 1,
        limit: 20,
      });

      expect(prisma.activityLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tenantId, deletedAt: null },
          skip: 0,
          take: 20,
        }),
      );
      expect(result.data.meta).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
      expect(result.data.items[0]?.description).toContain("Updated status");
    });
  });

  describe("getEntityActivity", () => {
    it("filters deletedAt: null and returns paginated results", async () => {
      vi.mocked(prisma.activityLog.findMany).mockResolvedValue([]);
      vi.mocked(prisma.activityLog.count).mockResolvedValue(0);

      const result = await getEntityActivity("task", "task-1", tenantId, {
        page: 2,
        limit: 15,
      });

      expect(prisma.activityLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            entityType: "task",
            entityId: "task-1",
            tenantId,
            deletedAt: null,
          },
          skip: 15,
          take: 15,
        }),
      );
      expect(result.data.meta).toEqual({
        page: 2,
        limit: 15,
        total: 0,
        totalPages: 0,
      });
    });
  });

  describe("getActivityStats", () => {
    it("enforces deletedAt: null across all aggregate queries", async () => {
      vi.mocked(prisma.activityLog.groupBy)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);
      vi.mocked(prisma.activityLog.count).mockResolvedValue(0);

      const result = await getActivityStats(tenantId, "30");

      for (const call of vi.mocked(prisma.activityLog.groupBy).mock.calls) {
        expect(call[0]?.where).toMatchObject({
          tenantId,
          deletedAt: null,
        });
      }
      expect(prisma.activityLog.count).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ tenantId, deletedAt: null }),
        }),
      );
      expect(prisma.user.findMany).not.toHaveBeenCalled();
      expect(result.data.total).toBe(0);
    });
  });
});
