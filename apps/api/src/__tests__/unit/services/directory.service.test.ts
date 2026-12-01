import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getProjectDirectory,
  addProjectMember,
  removeProjectMember,
  deleteProjectContact,
} from "@/modules/projects/services/directory.service.js";
import { prisma } from "@pillar/database";
import { invalidateProjectAccessCache } from "@/plugins/rbac.plugin.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
    },
    projectContact: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    subcontractor: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
    projectMember: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      upsert: vi.fn(),
      updateMany: vi.fn(),
    },
    tenantMembership: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/plugins/rbac.plugin.js", () => ({
  invalidateProjectAccessCache: vi.fn().mockResolvedValue(undefined),
}));

describe("Directory Service", () => {
  const tenantId = "tenant-dir-1";
  const projectId = "proj-dir-1";
  const userId = "user-dir-1";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getProjectDirectory", () => {
    it("returns NOT_FOUND when project is missing or soft-deleted", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await getProjectDirectory(projectId, tenantId);

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
        select: { id: true },
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("pushes search OR filters and skip/take pagination down to PostgreSQL while enforcing deletedAt: null", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);

      vi.mocked(prisma.projectContact.count).mockResolvedValue(1);
      vi.mocked(prisma.subcontractor.count).mockResolvedValue(0);
      vi.mocked(prisma.projectMember.count).mockResolvedValue(0);

      vi.mocked(prisma.projectContact.findMany).mockResolvedValue([
        {
          id: "contact-115",
          name: "Zelda Architect",
          company: "Design Co",
          role: "Engineer",
          email: null,
          phone: null,
          address: null,
          isPrimary: false,
          notes: null,
        },
      ] as unknown as Awaited<
        ReturnType<typeof prisma.projectContact.findMany>
      >);

      const result = await getProjectDirectory(projectId, tenantId, {
        page: 1,
        limit: 10,
        search: "zelda",
      });

      const expectedContactWhere = {
        projectId,
        tenantId,
        deletedAt: null,
        OR: [
          { name: { contains: "zelda", mode: "insensitive" } },
          { company: { contains: "zelda", mode: "insensitive" } },
          { role: { contains: "zelda", mode: "insensitive" } },
          { email: { contains: "zelda", mode: "insensitive" } },
        ],
      };

      expect(prisma.projectContact.count).toHaveBeenCalledWith({
        where: expectedContactWhere,
      });
      expect(prisma.projectContact.findMany).toHaveBeenCalledWith({
        where: expectedContactWhere,
        orderBy: { name: "asc" },
        skip: 0,
        take: 1,
      });
      // Buckets with 0 matching rows skip unnecessary findMany calls
      expect(prisma.subcontractor.findMany).not.toHaveBeenCalled();
      expect(prisma.projectMember.findMany).not.toHaveBeenCalled();
      expect(result).toEqual({
        data: [
          expect.objectContaining({
            id: "contact-115",
            name: "Zelda Architect",
          }),
        ],
        pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
      });
    });

    it("computes cross-bucket skip/take offsets in PostgreSQL across contacts, subcontractors, and members", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);

      // Total = 12 (8 contacts, 3 subcontractors, 1 member). Page 2 limit 5 => global [5..10):
      // contacts: skip 5, take 3; subcontractors: skip 0, take 2; members: skip (not queried)
      vi.mocked(prisma.projectContact.count).mockResolvedValue(8);
      vi.mocked(prisma.subcontractor.count).mockResolvedValue(3);
      vi.mocked(prisma.projectMember.count).mockResolvedValue(1);

      vi.mocked(prisma.projectContact.findMany).mockResolvedValue([
        {
          id: "c-6",
          name: "C6",
          company: null,
          role: "Arch",
          email: null,
          phone: null,
          address: null,
          isPrimary: false,
          notes: null,
        },
        {
          id: "c-7",
          name: "C7",
          company: null,
          role: "Arch",
          email: null,
          phone: null,
          address: null,
          isPrimary: false,
          notes: null,
        },
        {
          id: "c-8",
          name: "C8",
          company: null,
          role: "Arch",
          email: null,
          phone: null,
          address: null,
          isPrimary: false,
          notes: null,
        },
      ] as unknown as Awaited<
        ReturnType<typeof prisma.projectContact.findMany>
      >);
      vi.mocked(prisma.subcontractor.findMany).mockResolvedValue([
        {
          id: "s-1",
          contactName: null,
          companyName: "Sub 1",
          trade: "Steel",
          email: null,
          phone: null,
          address: null,
          notes: null,
        },
        {
          id: "s-2",
          contactName: null,
          companyName: "Sub 2",
          trade: "HVAC",
          email: null,
          phone: null,
          address: null,
          notes: null,
        },
      ] as unknown as Awaited<
        ReturnType<typeof prisma.subcontractor.findMany>
      >);

      const result = await getProjectDirectory(projectId, tenantId, {
        page: 2,
        limit: 5,
      });

      expect(prisma.projectContact.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 5, take: 3 }),
      );
      expect(prisma.subcontractor.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 0, take: 2 }),
      );
      expect(prisma.projectMember.findMany).not.toHaveBeenCalled();
      expect(result.data).toHaveLength(5);
      expect(result.pagination).toEqual({
        page: 2,
        limit: 5,
        total: 12,
        totalPages: 3,
      });
    });
  });

  describe("addProjectMember", () => {
    it("rejects invalid member roles", async () => {
      const result = await addProjectMember({
        tenantId,
        projectId,
        userId,
        role: "superadmin",
      });

      expect(result.error).toBe("BAD_REQUEST");
      expect(prisma.project.findFirst).not.toHaveBeenCalled();
    });

    it("rejects users who do not belong to the tenant", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);
      vi.mocked(prisma.tenantMembership.findUnique).mockResolvedValue(null);

      const result = await addProjectMember({
        tenantId,
        projectId,
        userId,
        role: "member",
      });

      expect(result).toEqual({
        error: "BAD_REQUEST",
        message: "User must be a member of the tenant to join a project",
      });
      expect(prisma.projectMember.upsert).not.toHaveBeenCalled();
    });
  });

  describe("removeProjectMember", () => {
    it("prevents removing the last project lead", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);
      vi.mocked(prisma.projectMember.findFirst).mockResolvedValue({
        id: "pm-1",
        role: "lead",
        userId,
      } as unknown as Awaited<
        ReturnType<typeof prisma.projectMember.findFirst>
      >);
      vi.mocked(prisma.projectMember.count).mockResolvedValue(0);

      const result = await removeProjectMember({ tenantId, projectId, userId });

      expect(result).toEqual({
        error: "BAD_REQUEST",
        message: "Cannot remove the last project lead",
      });
      expect(prisma.projectMember.updateMany).not.toHaveBeenCalled();
    });

    it("soft-deletes a lead when another lead exists and invalidates access cache", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
      } as unknown as Awaited<ReturnType<typeof prisma.project.findFirst>>);
      vi.mocked(prisma.projectMember.findFirst).mockResolvedValue({
        id: "pm-1",
        role: "lead",
        userId,
      } as unknown as Awaited<
        ReturnType<typeof prisma.projectMember.findFirst>
      >);
      vi.mocked(prisma.projectMember.count).mockResolvedValue(1);
      vi.mocked(prisma.projectMember.updateMany).mockResolvedValue({
        count: 1,
      });

      const result = await removeProjectMember({ tenantId, projectId, userId });

      expect(prisma.projectMember.updateMany).toHaveBeenCalledWith({
        where: { id: "pm-1", tenantId, deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
      expect(invalidateProjectAccessCache).toHaveBeenCalledWith(
        tenantId,
        projectId,
        userId,
      );
      expect(result).toEqual({ data: true });
    });
  });

  describe("deleteProjectContact", () => {
    it("soft-deletes contact scoped by tenantId and deletedAt: null", async () => {
      vi.mocked(prisma.projectContact.updateMany).mockResolvedValue({
        count: 1,
      });

      const result = await deleteProjectContact("contact-1", tenantId);

      expect(prisma.projectContact.updateMany).toHaveBeenCalledWith({
        where: { id: "contact-1", tenantId, deletedAt: null },
        data: { deletedAt: expect.any(Date) },
      });
      expect(result).toEqual({ data: true });
    });
  });
});
