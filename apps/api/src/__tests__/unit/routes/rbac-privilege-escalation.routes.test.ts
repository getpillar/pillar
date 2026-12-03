import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify, { FastifyInstance, FastifyRequest } from "fastify";
import jwt from "@fastify/jwt";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Permission, Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { memberRoutes } from "@/modules/invitations/routes/member.routes.js";
import { invitationRoutes } from "@/modules/invitations/routes/invitation.routes.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    tenantMembership: {
      findFirst: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      count: vi.fn().mockResolvedValue(1),
    },
    invitation: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    subscription: {
      findUnique: vi.fn().mockResolvedValue({ seatLimit: 25 }),
    },
  },
  runInTransaction: vi.fn((fn) => fn({})),
}));

vi.mock("@/plugins/tenant.plugin.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/plugins/tenant.plugin.js")>();
  return {
    ...actual,
    invalidateMembershipCache: vi.fn(),
  };
});

vi.mock("@/common/queues.js", () => ({
  notificationsQueue: {
    add: vi.fn().mockResolvedValue({ id: "job-1" }),
  },
}));

import { prisma } from "@pillar/database";

type MembershipRow = NonNullable<
  Awaited<ReturnType<typeof prisma.tenantMembership.findFirst>>
>;

describe("SEC-02: Member & Invitation RBAC Privilege Escalation Routes", () => {
  let app: FastifyInstance;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;
  let currentPermissions: Permission[] | undefined;

  const tenantId = "11111111-1111-1111-1111-111111111111";
  const callerUserId = "22222222-2222-2222-2222-222222222222";
  const targetUserId = "33333333-3333-3333-3333-333333333333";
  const targetMemberId = "44444444-4444-4444-4444-444444444444";

  const makeToken = () =>
    app.jwt.sign({
      sub: callerUserId,
      tenantId,
    });

  beforeEach(async () => {
    vi.clearAllMocks();
    currentTenantId = tenantId;
    currentUserId = callerUserId;
    currentRole = Role.Manager;
    currentPermissions = [
      Permission.READ_PROJECTS,
      Permission.MANAGE_USERS,
      Permission.MANAGE_ROLES,
    ];

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);
    await app.register(jwt, {
      secret: "test-secret-key-at-least-32-characters-long",
    });

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: FastifyRequest) => {
      req.tenantId = currentTenantId;
      req.userId = currentUserId;
      req.userRole = currentRole;
      req.userPermissions = currentPermissions;
    });

    await app.register(memberRoutes, { prefix: "/api/v1/members" });
    await app.register(invitationRoutes, { prefix: "/api/v1/invitations" });
    await app.ready();
  });

  it("blocks Manager from inviting Role.Admin or Role.Manager (403)", async () => {
    const token = makeToken();

    const adminInviteRes = await app.inject({
      method: "POST",
      url: "/api/v1/invitations",
      headers: { authorization: `Bearer ${token}` },
      payload: { email: "accomplice@example.com", role: Role.Admin },
    });
    expect(adminInviteRes.statusCode).toBe(403);

    const managerInviteRes = await app.inject({
      method: "POST",
      url: "/api/v1/invitations",
      headers: { authorization: `Bearer ${token}` },
      payload: { email: "peer@example.com", role: Role.Manager },
    });
    expect(managerInviteRes.statusCode).toBe(403);
    expect(prisma.invitation.create).not.toHaveBeenCalled();
  });

  it("blocks Admin from inviting Role.Admin while allowing Owner to invite Role.Admin", async () => {
    currentRole = Role.Admin;
    currentPermissions = [];
    const token = makeToken();

    const adminInviteAdmin = await app.inject({
      method: "POST",
      url: "/api/v1/invitations",
      headers: { authorization: `Bearer ${token}` },
      payload: { email: "newadmin@example.com", role: Role.Admin },
    });
    expect(adminInviteAdmin.statusCode).toBe(403);

    currentRole = Role.Owner;
    vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.invitation.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.invitation.create).mockResolvedValue({
      id: "inv-admin-1",
      tenantId,
      email: "newadmin@example.com",
      role: Role.Admin,
      expiresAt: new Date("2026-12-30T00:00:00.000Z"),
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
      tenant: { name: "Apex" },
      inviter: { name: "Owner" },
    } as never);

    const ownerInviteAdmin = await app.inject({
      method: "POST",
      url: "/api/v1/invitations",
      headers: { authorization: `Bearer ${token}` },
      payload: { email: "newadmin@example.com", role: Role.Admin },
    });
    expect(ownerInviteAdmin.statusCode).toBe(201);
  });

  it("blocks self-role/self-permission mutation on PATCH /api/v1/members/:id (403 CANNOT_MODIFY_SELF)", async () => {
    vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
      id: targetMemberId,
      tenantId,
      userId: callerUserId,
      role: Role.Manager,
      permissions: JSON.stringify(currentPermissions),
    } as unknown as MembershipRow);

    const res = await app.inject({
      method: "PATCH",
      url: `/api/v1/members/${targetMemberId}`,
      payload: {
        role: Role.Admin,
        permissions: [Permission.MANAGE_BILLING, Permission.DELETE_PROJECTS],
      },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("CANNOT_MODIFY_SELF");
    expect(prisma.tenantMembership.update).not.toHaveBeenCalled();
  });

  it("blocks peer/privilege escalation and unheld permission grants via PATCH /api/v1/members/:id", async () => {
    vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
      id: targetMemberId,
      tenantId,
      userId: targetUserId,
      role: Role.Member,
      permissions: "[]",
    } as unknown as MembershipRow);

    const promoteToAdmin = await app.inject({
      method: "PATCH",
      url: `/api/v1/members/${targetMemberId}`,
      payload: { role: Role.Admin },
    });
    expect(promoteToAdmin.statusCode).toBe(403);

    const grantUnheld = await app.inject({
      method: "PATCH",
      url: `/api/v1/members/${targetMemberId}`,
      payload: { permissions: [Permission.DELETE_PROJECTS] },
    });
    expect(grantUnheld.statusCode).toBe(403);

    // Manager promoting Viewer to Member without holding Member's default permissions is also blocked
    vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
      id: targetMemberId,
      tenantId,
      userId: targetUserId,
      role: Role.Viewer,
      permissions: "[]",
    } as unknown as MembershipRow);

    const indirectEscalation = await app.inject({
      method: "PATCH",
      url: `/api/v1/members/${targetMemberId}`,
      payload: { role: Role.Member },
    });
    expect(indirectEscalation.statusCode).toBe(403);
    expect(prisma.tenantMembership.update).not.toHaveBeenCalled();
  });

  it("allows Owner to assign and revoke Role.Admin while blocking Admin from modifying another Admin", async () => {
    currentRole = Role.Admin;
    currentPermissions = [];

    vi.mocked(prisma.tenantMembership.findFirst).mockResolvedValue({
      id: targetMemberId,
      tenantId,
      userId: targetUserId,
      role: Role.Admin,
      permissions: "[]",
    } as unknown as MembershipRow);

    const adminModifyingAdmin = await app.inject({
      method: "PATCH",
      url: `/api/v1/members/${targetMemberId}`,
      payload: { role: Role.Member },
    });
    expect(adminModifyingAdmin.statusCode).toBe(403);

    currentRole = Role.Owner;
    vi.mocked(prisma.tenantMembership.update).mockResolvedValue({
      id: targetMemberId,
      tenantId,
      userId: targetUserId,
      role: Role.Manager,
      permissions: "[]",
      user: {
        id: targetUserId,
        name: "Demoted Admin",
        email: "demoted@example.com",
        avatarUrl: null,
      },
    } as never);

    const ownerRevokingAdmin = await app.inject({
      method: "PATCH",
      url: `/api/v1/members/${targetMemberId}`,
      payload: { role: Role.Manager },
    });
    expect(ownerRevokingAdmin.statusCode).toBe(200);
  });
});
