import { describe, it, expect, vi, beforeEach } from "vitest";
import { Role } from "@pillar/shared";
import {
  getProjectUpdates,
  createProjectUpdate,
} from "@/modules/projects/services/project-updates.service.js";
import { prisma } from "@pillar/database";
import { notifyUsers } from "@/common/integrations/notifications.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
    },
    projectUpdate: {
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
    },
    tenantMembership: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue(undefined),
}));

describe("Project Updates Service", () => {
  const tenantId = "tenant-upd-1";
  const projectId = "proj-upd-1";
  const userId = "user-upd-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getProjectUpdates", () => {
    it("returns NOT_FOUND when project does not exist or is soft-deleted", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await getProjectUpdates({ projectId, tenantId });

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
        select: { id: true },
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("filters deletedAt: null and returns items with full pagination metadata", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);
      vi.mocked(prisma.projectUpdate.findMany).mockResolvedValue([
        { id: "upd-1", title: "Week 4 Progress" },
      ] as unknown as Awaited<
        ReturnType<typeof prisma.projectUpdate.findMany>
      >);
      vi.mocked(prisma.projectUpdate.count).mockResolvedValue(21);

      const result = await getProjectUpdates({
        projectId,
        tenantId,
        audience: "client",
        page: 2,
        limit: 10,
      });

      expect(prisma.projectUpdate.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            projectId,
            tenantId,
            deletedAt: null,
            audience: "client",
          },
          skip: 10,
          take: 10,
        }),
      );
      expect(result).toEqual({
        data: {
          items: [{ id: "upd-1", title: "Week 4 Progress" }],
          meta: { page: 2, limit: 10, total: 21, totalPages: 3 },
        },
      });
    });
  });

  describe("createProjectUpdate", () => {
    it("rejects member role with FORBIDDEN", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        role: Role.Member,
      } as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findFirst>
      >);

      const result = await createProjectUpdate({
        projectId,
        tenantId,
        userId,
        title: "Status Update",
        body: "Concrete poured on level 2",
      });

      expect(result).toEqual({ error: "FORBIDDEN" });
      expect(prisma.projectUpdate.create).not.toHaveBeenCalled();
    });

    it("allows Manager role, verifies non-deleted project, and notifies members", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        role: Role.Manager,
      } as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findFirst>
      >);
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        name: "Skyline",
        createdBy: "owner-1",
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);
      vi.mocked(prisma.projectUpdate.create).mockResolvedValue({
        id: "upd-new",
        title: "Milestone Reached",
      } as unknown as Awaited<ReturnType<typeof prisma.projectUpdate.create>>);
      vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
        { userId: "admin-1" },
      ] as unknown as Awaited<
        ReturnType<typeof prisma.tenantMembership.findMany>
      >);

      const result = await createProjectUpdate({
        projectId,
        tenantId,
        userId,
        title: "Milestone Reached",
        body: "Structural steel topped out",
      });

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
        select: { id: true, name: true, createdBy: true },
      });
      expect(notifyUsers).toHaveBeenCalledWith(
        prisma,
        expect.objectContaining({
          userIds: ["admin-1", "owner-1"],
        }),
      );
      expect(result).toEqual({
        data: { id: "upd-new", title: "Milestone Reached" },
      });
    });
  });
});
