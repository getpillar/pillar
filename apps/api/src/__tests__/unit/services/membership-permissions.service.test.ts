import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getTenantMembers,
  updateMemberPermissions,
  removeTenantMember,
} from "@/modules/invitations/services/invitation.service.js";
import { Role, Permission, DEFAULT_ROLE_PERMISSIONS } from "@pillar/shared";

vi.mock("@pillar/database", () => ({
  prisma: {
    tenantMembership: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      count: vi.fn().mockResolvedValue(1),
    },
  },
  runInTransaction: vi.fn((fn) => fn({})),
}));

vi.mock("@/plugins/tenant.plugin.js", () => ({
  invalidateMembershipCache: vi.fn(),
}));

import { prisma } from "@pillar/database";
import { invalidateMembershipCache } from "@/plugins/tenant.plugin.js";

type MemberFindManyResult = Awaited<
  ReturnType<typeof prisma.tenantMembership.findMany>
>;
type MemberFindFirstResult = Awaited<
  ReturnType<typeof prisma.tenantMembership.findFirst>
>;
type MemberUpdateResult = Awaited<
  ReturnType<typeof prisma.tenantMembership.update>
>;

describe("Membership Permissions Service", () => {
  const tenantId = "tenant-123";
  const memberId = "membership-456";
  const userId = "user-789";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getTenantMembers", () => {
    it("returns members with inherited default permissions when custom permissions are empty", async () => {
      vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
        {
          id: memberId,
          tenantId,
          userId,
          role: "member",
          permissions: "[]",
          joinedAt: new Date("2026-01-01"),
          user: {
            id: userId,
            name: "John Doe",
            email: "john@example.com",
            avatarUrl: null,
            phone: null,
            createdAt: new Date("2026-01-01"),
          },
        } as unknown as MemberFindManyResult[number],
      ]);

      const result = await getTenantMembers(tenantId);

      expect(result.data).toHaveLength(1);
      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
      const member = result.data[0]!;
      expect(member).toBeDefined();
      expect(member.role).toBe("member");
      expect(member.permissions).toEqual([]);
      expect(member.effectivePermissions).toEqual(
        DEFAULT_ROLE_PERMISSIONS[Role.Member],
      );
    });

    it("returns explicit custom permissions when configured", async () => {
      vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
        {
          id: memberId,
          tenantId,
          userId,
          role: "member",
          permissions: JSON.stringify([Permission.MANAGE_BUDGET]),
          joinedAt: new Date("2026-01-01"),
          user: {
            id: userId,
            name: "Jane Doe",
            email: "jane@example.com",
            avatarUrl: null,
            phone: null,
            createdAt: new Date("2026-01-01"),
          },
        } as unknown as MemberFindManyResult[number],
      ]);

      const result = await getTenantMembers(tenantId);

      expect(result.data).toHaveLength(1);
      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
      const member = result.data[0]!;
      expect(member).toBeDefined();
      expect(member.permissions).toEqual([Permission.MANAGE_BUDGET]);
      expect(member.effectivePermissions).toEqual([Permission.MANAGE_BUDGET]);
    });

    it("correctly resolves default permissions for Admin and Client via map lookup (Point 3.4)", async () => {
      vi.mocked(prisma.tenantMembership.findMany).mockResolvedValue([
        {
          id: "m-admin",
          tenantId,
          userId: "u-admin",
          role: Role.Admin,
          permissions: "[]",
          joinedAt: new Date("2026-01-01"),
          user: {
            id: "u-admin",
            name: "Admin User",
            email: "admin@example.com",
            avatarUrl: null,
            phone: null,
            createdAt: new Date("2026-01-01"),
          },
        } as unknown as MemberFindManyResult[number],
        {
          id: "m-client",
          tenantId,
          userId: "u-client",
          role: Role.Client,
          permissions: "[]",
          joinedAt: new Date("2026-01-01"),
          user: {
            id: "u-client",
            name: "Client User",
            email: "client@example.com",
            avatarUrl: null,
            phone: null,
            createdAt: new Date("2026-01-01"),
          },
        } as unknown as MemberFindManyResult[number],
      ]);
      vi.mocked(prisma.tenantMembership.count).mockResolvedValue(2);

      const result = await getTenantMembers(tenantId);

      expect(result.data).toHaveLength(2);
      expect(result.data[0]!.effectivePermissions).toEqual(
        DEFAULT_ROLE_PERMISSIONS[Role.Admin],
      );
      expect(result.data[1]!.effectivePermissions).toEqual(
        DEFAULT_ROLE_PERMISSIONS[Role.Client],
      );
    });
  });

  describe("updateMemberPermissions", () => {
    it("returns NOT_FOUND if membership does not exist", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue(null);

      const result = await updateMemberPermissions(
        tenantId,
        memberId,
        { role: Role.Manager },
        Role.Admin,
      );

      expect(result.error).toBe("NOT_FOUND");
    });

    it("prevents demoting an owner", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId,
        role: "owner",
      } as unknown as MemberFindFirstResult);

      const result = await updateMemberPermissions(
        tenantId,
        memberId,
        { role: Role.Member },
        Role.Owner,
      );

      expect(result.error).toBe("CANNOT_DEMOTE_OWNER");
    });

    it("prevents a non-owner from modifying an owner", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId,
        role: "owner",
      } as unknown as MemberFindFirstResult);

      const result = await updateMemberPermissions(
        tenantId,
        memberId,
        { permissions: [Permission.READ_PROJECTS] },
        Role.Admin,
      );

      expect(result.error).toBe("FORBIDDEN");
    });

    it("successfully updates role and permissions and invalidates cache", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId,
        role: "member",
      } as unknown as MemberFindFirstResult);

      vi.mocked(prisma.tenantMembership.update).mockResolvedValue({
        id: memberId,
        tenantId,
        userId,
        role: "manager",
        permissions: JSON.stringify([
          Permission.READ_PROJECTS,
          Permission.MANAGE_BUDGET,
        ]),
        user: { id: userId, name: "John", email: "john@example.com" },
      } as unknown as MemberUpdateResult);

      const result = await updateMemberPermissions(
        tenantId,
        memberId,
        {
          role: Role.Manager,
          permissions: [Permission.READ_PROJECTS, Permission.MANAGE_BUDGET],
        },
        Role.Admin,
      );

      expect(result.data).toBeDefined();
      expect(prisma.tenantMembership.update).toHaveBeenCalledWith({
        where: { id: memberId },
        data: {
          role: "manager",
          permissions: JSON.stringify([
            Permission.READ_PROJECTS,
            Permission.MANAGE_BUDGET,
          ]),
        },
        include: expect.any(Object),
      });
      expect(invalidateMembershipCache).toHaveBeenCalledWith(userId, tenantId);
    });

    it("disallows self-mutation via updateMemberPermissions (SEC-02)", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId,
        role: "manager",
        permissions: JSON.stringify([Permission.MANAGE_ROLES]),
      } as unknown as MemberFindFirstResult);

      const result = await updateMemberPermissions(
        tenantId,
        memberId,
        { role: Role.Admin },
        Role.Manager,
        userId,
        [Permission.MANAGE_ROLES],
      );

      expect(result.error).toBe("CANNOT_MODIFY_SELF");
      expect(prisma.tenantMembership.update).not.toHaveBeenCalled();
    });

    it("forbids non-Owners from assigning or modifying Role.Admin (SEC-02)", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId: "target-user-id",
        role: "member",
        permissions: "[]",
      } as unknown as MemberFindFirstResult);

      const managerEscalating = await updateMemberPermissions(
        tenantId,
        memberId,
        { role: Role.Admin },
        Role.Manager,
        "caller-user-id",
        [Permission.MANAGE_ROLES, Permission.MANAGE_USERS],
      );
      expect(managerEscalating.error).toBe("FORBIDDEN");

      const adminEscalating = await updateMemberPermissions(
        tenantId,
        memberId,
        { role: Role.Admin },
        Role.Admin,
        "caller-user-id",
      );
      expect(adminEscalating.error).toBe("FORBIDDEN");

      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId: "other-admin-id",
        role: "admin",
        permissions: "[]",
      } as unknown as MemberFindFirstResult);

      const adminModifyingAdmin = await updateMemberPermissions(
        tenantId,
        memberId,
        { role: Role.Member },
        Role.Admin,
        "caller-user-id",
      );
      expect(adminModifyingAdmin.error).toBe("FORBIDDEN");
      expect(prisma.tenantMembership.update).not.toHaveBeenCalled();
    });

    it("forbids granting permissions the caller does not personally hold (SEC-02)", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId: "target-user-id",
        role: "viewer",
        permissions: "[]",
      } as unknown as MemberFindFirstResult);

      const explicitUnheld = await updateMemberPermissions(
        tenantId,
        memberId,
        {
          permissions: [Permission.READ_PROJECTS, Permission.MANAGE_BILLING],
        },
        Role.Manager,
        "caller-user-id",
        [Permission.READ_PROJECTS, Permission.MANAGE_ROLES],
      );
      expect(explicitUnheld.error).toBe("FORBIDDEN");

      const implicitViaRoleDefault = await updateMemberPermissions(
        tenantId,
        memberId,
        { role: Role.Member },
        Role.Manager,
        "caller-user-id",
        [Permission.READ_PROJECTS, Permission.MANAGE_ROLES],
      );
      expect(implicitViaRoleDefault.error).toBe("FORBIDDEN");
      expect(prisma.tenantMembership.update).not.toHaveBeenCalled();
    });

    it("allows Owner to assign and revoke Role.Admin (SEC-02)", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId: "target-user-id",
        role: "manager",
        permissions: "[]",
      } as unknown as MemberFindFirstResult);

      vi.mocked(prisma.tenantMembership.update).mockResolvedValue({
        id: memberId,
        tenantId,
        userId: "target-user-id",
        role: "admin",
        permissions: "[]",
        user: { id: "target-user-id", name: "Target", email: "t@example.com" },
      } as unknown as MemberUpdateResult);

      const res = await updateMemberPermissions(
        tenantId,
        memberId,
        { role: Role.Admin },
        Role.Owner,
        "owner-user-id",
      );

      expect(res.data).toBeDefined();
      expect(prisma.tenantMembership.update).toHaveBeenCalledTimes(1);
    });
  });

  describe("removeTenantMember", () => {
    it("prevents removing the organization owner", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId,
        role: "owner",
      } as unknown as MemberFindFirstResult);

      const result = await removeTenantMember(
        tenantId,
        memberId,
        "other-user",
        Role.Admin,
      );

      expect(result.error).toBe("CANNOT_REMOVE_OWNER");
    });

    it("prevents removing oneself", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId,
        role: "member",
      } as unknown as MemberFindFirstResult);

      const result = await removeTenantMember(
        tenantId,
        memberId,
        userId,
        Role.Admin,
      );

      expect(result.error).toBe("CANNOT_REMOVE_SELF");
    });

    it("successfully deletes member and invalidates cache", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId,
        role: "member",
      } as unknown as MemberFindFirstResult);

      const result = await removeTenantMember(
        tenantId,
        memberId,
        "caller-user-id",
        Role.Admin,
      );

      expect(result.data).toBe(true);
      expect(prisma.tenantMembership.delete).toHaveBeenCalledWith({
        where: { id: memberId },
      });
      expect(invalidateMembershipCache).toHaveBeenCalledWith(userId, tenantId);
    });

    it("disallows self-mutation via updateMemberPermissions (SEC-02)", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId,
        role: "manager",
        permissions: JSON.stringify([Permission.MANAGE_ROLES]),
      } as unknown as MemberFindFirstResult);

      const result = await updateMemberPermissions(
        tenantId,
        memberId,
        { role: Role.Admin },
        Role.Manager,
        userId,
        [Permission.MANAGE_ROLES],
      );

      expect(result.error).toBe("CANNOT_MODIFY_SELF");
      expect(prisma.tenantMembership.update).not.toHaveBeenCalled();
    });

    it("forbids non-Owners from assigning or modifying Role.Admin (SEC-02)", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId: "target-user-id",
        role: "member",
        permissions: "[]",
      } as unknown as MemberFindFirstResult);

      const managerEscalating = await updateMemberPermissions(
        tenantId,
        memberId,
        { role: Role.Admin },
        Role.Manager,
        "caller-user-id",
        [Permission.MANAGE_ROLES, Permission.MANAGE_USERS],
      );
      expect(managerEscalating.error).toBe("FORBIDDEN");

      const adminEscalating = await updateMemberPermissions(
        tenantId,
        memberId,
        { role: Role.Admin },
        Role.Admin,
        "caller-user-id",
      );
      expect(adminEscalating.error).toBe("FORBIDDEN");

      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId: "other-admin-id",
        role: "admin",
        permissions: "[]",
      } as unknown as MemberFindFirstResult);

      const adminModifyingAdmin = await updateMemberPermissions(
        tenantId,
        memberId,
        { role: Role.Member },
        Role.Admin,
        "caller-user-id",
      );
      expect(adminModifyingAdmin.error).toBe("FORBIDDEN");
      expect(prisma.tenantMembership.update).not.toHaveBeenCalled();
    });

    it("forbids granting permissions the caller does not personally hold (SEC-02)", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId: "target-user-id",
        role: "viewer",
        permissions: "[]",
      } as unknown as MemberFindFirstResult);

      const explicitUnheld = await updateMemberPermissions(
        tenantId,
        memberId,
        {
          permissions: [Permission.READ_PROJECTS, Permission.MANAGE_BILLING],
        },
        Role.Manager,
        "caller-user-id",
        [Permission.READ_PROJECTS, Permission.MANAGE_ROLES],
      );
      expect(explicitUnheld.error).toBe("FORBIDDEN");

      const implicitViaRoleDefault = await updateMemberPermissions(
        tenantId,
        memberId,
        { role: Role.Member },
        Role.Manager,
        "caller-user-id",
        [Permission.READ_PROJECTS, Permission.MANAGE_ROLES],
      );
      expect(implicitViaRoleDefault.error).toBe("FORBIDDEN");
      expect(prisma.tenantMembership.update).not.toHaveBeenCalled();
    });

    it("allows Owner to assign and revoke Role.Admin (SEC-02)", async () => {
      vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
        id: memberId,
        tenantId,
        userId: "target-user-id",
        role: "manager",
        permissions: "[]",
      } as unknown as MemberFindFirstResult);

      vi.mocked(prisma.tenantMembership.update).mockResolvedValue({
        id: memberId,
        tenantId,
        userId: "target-user-id",
        role: "admin",
        permissions: "[]",
        user: { id: "target-user-id", name: "Target", email: "t@example.com" },
      } as unknown as MemberUpdateResult);

      const res = await updateMemberPermissions(
        tenantId,
        memberId,
        { role: Role.Admin },
        Role.Owner,
        "owner-user-id",
      );

      expect(res.data).toBeDefined();
      expect(prisma.tenantMembership.update).toHaveBeenCalledTimes(1);
    });
  });
});
