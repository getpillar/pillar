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
});
