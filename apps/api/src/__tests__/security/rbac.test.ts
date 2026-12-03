import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  createAuthenticatedUser,
  seedProject,
  cleanDatabase,
} from "@/__tests__/helpers/test-helpers.js";

describe("RBAC (Role-Based Access Control)", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let ownerToken: string;
  let adminToken: string;
  let memberToken: string;
  let viewerToken: string;
  let tenantId: string;
  let projectId: string;

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
  });

  beforeAll(async () => {
    await cleanDatabase();

    // The user who creates the tenant gets the "owner" role
    const ownerAuth = await createAuthenticatedUser(app, {
      email: "owner@example.com",
    });
    ownerToken = ownerAuth.accessToken;
    tenantId = ownerAuth.tenantId;

    // Seed a project to test permissions on
    const project = await seedProject(app, ownerToken, {
      name: "RBAC Project",
    });
    projectId = project.id;

    // Helper to invite user and get token (skipping email invite for tests by directly inserting or using an API if exists)
    // Since we are black-box testing the API, we can either use an admin invite endpoint or direct DB insertion.
    // For now, let's assume there is an invite flow or we can directly assign roles.
    // If direct role assignment isn't exposed, we might need a test helper that hits the DB for setup, but for now we'll mock the roles if needed,
    // or assume we have endpoints for it. Let's use the DB to quickly add members to the tenant for this test.
    const { prisma } = await import("@pillar/database");

    const createUserWithRole = async (email: string, role: string) => {
      // Create user
      const auth = await createAuthenticatedUser(app, {
        email,
        tenantName: `Temp ${email}`, // Registers a new tenant...
      });

      // ...but we will re-assign them to our main tenant
      await prisma.tenantMembership.update({
        where: {
          tenantId_userId: {
            tenantId: auth.tenantId,
            userId: auth.user.id,
          },
        },
        data: {
          tenantId: tenantId,
          role: role as "admin" | "owner" | "member" | "viewer",
        },
      });

      if (role === "member" || role === "viewer") {
        await prisma.projectMember.create({
          data: {
            tenantId,
            projectId,
            userId: auth.user.id,
            role,
          },
        });
      }

      return auth.accessToken;
    };

    adminToken = await createUserWithRole("admin@example.com", "admin");
    memberToken = await createUserWithRole("member@example.com", "member");
    viewerToken = await createUserWithRole("viewer@example.com", "viewer");
  });

  describe("Project Deletion", () => {
    it("owner can delete a project", async () => {
      const tempProject = await seedProject(app, ownerToken);
      const response = await app.inject({
        method: "DELETE",
        url: `/api/v1/projects/${tempProject.id}`,
        headers: {
          Authorization: `Bearer ${ownerToken}`,
          "X-Tenant-ID": tenantId,
        },
      });
      expect(response.statusCode).toBe(204);
    });

    it("admin can delete a project", async () => {
      const tempProject = await seedProject(app, ownerToken);
      const response = await app.inject({
        method: "DELETE",
        url: `/api/v1/projects/${tempProject.id}`,
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "X-Tenant-ID": tenantId,
        },
      });
      expect(response.statusCode).toBe(204);
    });

    it("member cannot delete a project", async () => {
      const response = await app.inject({
        method: "DELETE",
        url: `/api/v1/projects/${projectId}`,
        headers: {
          Authorization: `Bearer ${memberToken}`,
          "X-Tenant-ID": tenantId,
        },
      });
      expect(response.statusCode).toBe(403);
    });

    it("viewer cannot delete a project", async () => {
      const response = await app.inject({
        method: "DELETE",
        url: `/api/v1/projects/${projectId}`,
        headers: {
          Authorization: `Bearer ${viewerToken}`,
          "X-Tenant-ID": tenantId,
        },
      });
      expect(response.statusCode).toBe(403);
    });
  });

  describe("Task Operations", () => {
    it("viewer cannot create a task", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/tasks",
        payload: {
          projectId,
          title: "Viewer Task",
        },
        headers: {
          Authorization: `Bearer ${viewerToken}`,
          "X-Tenant-ID": tenantId,
        },
      });
      expect(response.statusCode).toBe(403);
    });

    it("member can create a task", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/tasks",
        payload: {
          projectId,
          title: "Member Task",
        },
        headers: {
          Authorization: `Bearer ${memberToken}`,
          "X-Tenant-ID": tenantId,
        },
      });
      expect(response.statusCode).toBe(201);
    });
  });

  describe("Financial Mutations RBAC", () => {
    it("viewer cannot create retainage records", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/retainage",
        payload: {
          projectId,
          subcontractorId: "00000000-0000-0000-0000-000000000001",
          retainagePercent: 10,
          grossAmount: 50000,
          retainedAmount: 5000,
          periodFrom: "2026-01-01T00:00:00.000Z",
          periodTo: "2026-01-31T00:00:00.000Z",
        },
        headers: {
          Authorization: `Bearer ${viewerToken}`,
          "X-Tenant-ID": tenantId,
        },
      });
      expect(response.statusCode).toBe(403);
    });

    it("viewer cannot create check runs", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/check-runs",
        payload: {
          title: "Viewer Check Run Attempt",
          runDate: new Date().toISOString(),
          paymentMethod: "check",
        },
        headers: {
          Authorization: `Bearer ${viewerToken}`,
          "X-Tenant-ID": tenantId,
        },
      });
      expect(response.statusCode).toBe(403);
    });

    it("viewer cannot update payment application status", async () => {
      const response = await app.inject({
        method: "PUT",
        url: "/api/v1/finance/payment-applications/00000000-0000-0000-0000-000000000001/status",
        payload: {
          status: "approved",
        },
        headers: {
          Authorization: `Bearer ${viewerToken}`,
          "X-Tenant-ID": tenantId,
        },
      });
      expect(response.statusCode).toBe(403);
    });

    it("member cannot approve retainage releases", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/retainage/releases/00000000-0000-0000-0000-000000000001/approve",
        payload: {},
        headers: {
          Authorization: `Bearer ${memberToken}`,
          "X-Tenant-ID": tenantId,
        },
      });
      expect(response.statusCode).toBe(403);
    });

    it("member cannot approve per diem records", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/per-diem/00000000-0000-0000-0000-000000000001/approve",
        payload: {},
        headers: {
          Authorization: `Bearer ${memberToken}`,
          "X-Tenant-ID": tenantId,
        },
      });
      expect(response.statusCode).toBe(403);
    });

    it("viewer cannot trigger cash flow forecast generation", async () => {
      const response = await app.inject({
        method: "POST",
        url: `/api/v1/finance/projects/${projectId}/cash-flow/generate`,
        headers: {
          Authorization: `Bearer ${viewerToken}`,
          "X-Tenant-ID": tenantId,
        },
      });
      expect(response.statusCode).toBe(403);
    });
  });

  describe("SEC-02: RBAC Privilege Escalation Prevention", () => {
    let managerToken: string;
    let managerMembershipId: string;
    let memberMembershipId: string;
    let adminMembershipId: string;

    beforeAll(async () => {
      const { prisma } = await import("@pillar/database");
      const { Permission } = await import("@pillar/shared");

      const managerAuth = await createAuthenticatedUser(app, {
        email: "rbac-manager@example.com",
        tenantName: "Temp Manager Tenant",
      });

      const updatedManagerMembership = await prisma.tenantMembership.update({
        where: {
          tenantId_userId: {
            tenantId: managerAuth.tenantId,
            userId: managerAuth.user.id,
          },
        },
        data: {
          tenantId,
          role: "manager",
          permissions: JSON.stringify([
            Permission.READ_PROJECTS,
            Permission.MANAGE_USERS,
            Permission.MANAGE_ROLES,
          ]),
        },
      });
      managerToken = managerAuth.accessToken;
      managerMembershipId = updatedManagerMembership.id;

      const memberRecord = await prisma.tenantMembership.findFirstOrThrow({
        where: { tenantId, role: "member" },
      });
      memberMembershipId = memberRecord.id;

      const adminRecord = await prisma.tenantMembership.findFirstOrThrow({
        where: { tenantId, role: "admin" },
      });
      adminMembershipId = adminRecord.id;
    });

    it("forbids non-Owner (Manager and Admin) from inviting users as Role.Admin", async () => {
      const managerInvite = await app.inject({
        method: "POST",
        url: "/api/v1/invitations",
        headers: {
          Authorization: `Bearer ${managerToken}`,
          "X-Tenant-ID": tenantId,
        },
        payload: {
          email: "escalate-via-manager@example.com",
          role: "admin",
        },
      });
      expect(managerInvite.statusCode).toBe(403);

      const adminInvite = await app.inject({
        method: "POST",
        url: "/api/v1/invitations",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "X-Tenant-ID": tenantId,
        },
        payload: {
          email: "escalate-via-admin@example.com",
          role: "admin",
        },
      });
      expect(adminInvite.statusCode).toBe(403);
    });

    it("forbids Manager from self-escalating role or permissions via PATCH /members/:id", async () => {
      const response = await app.inject({
        method: "PATCH",
        url: `/api/v1/members/${managerMembershipId}`,
        headers: {
          Authorization: `Bearer ${managerToken}`,
          "X-Tenant-ID": tenantId,
        },
        payload: {
          role: "admin",
        },
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe("CANNOT_MODIFY_SELF");
    });

    it("forbids Manager from promoting an accomplice to Role.Admin or granting unheld permissions", async () => {
      const { Permission } = await import("@pillar/shared");

      const promoteToAdmin = await app.inject({
        method: "PATCH",
        url: `/api/v1/members/${memberMembershipId}`,
        headers: {
          Authorization: `Bearer ${managerToken}`,
          "X-Tenant-ID": tenantId,
        },
        payload: {
          role: "admin",
        },
      });
      expect(promoteToAdmin.statusCode).toBe(403);

      const grantUnheld = await app.inject({
        method: "PATCH",
        url: `/api/v1/members/${memberMembershipId}`,
        headers: {
          Authorization: `Bearer ${managerToken}`,
          "X-Tenant-ID": tenantId,
        },
        payload: {
          permissions: [Permission.MANAGE_BILLING, Permission.DELETE_PROJECTS],
        },
      });
      expect(grantUnheld.statusCode).toBe(403);
    });

    it("forbids Admin from modifying another Admin while permitting Owner to revoke Admin", async () => {
      const adminModifySelfOrPeer = await app.inject({
        method: "PATCH",
        url: `/api/v1/members/${adminMembershipId}`,
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "X-Tenant-ID": tenantId,
        },
        payload: {
          role: "viewer",
        },
      });
      expect(adminModifySelfOrPeer.statusCode).toBe(403);

      const ownerRevokesAdmin = await app.inject({
        method: "PATCH",
        url: `/api/v1/members/${adminMembershipId}`,
        headers: {
          Authorization: `Bearer ${ownerToken}`,
          "X-Tenant-ID": tenantId,
        },
        payload: {
          role: "manager",
        },
      });
      expect(ownerRevokesAdmin.statusCode).toBe(200);
    });
  });
});
