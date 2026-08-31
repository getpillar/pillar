import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  createAuthenticatedUser,
  createSecondTenant,
  seedProject,
  seedTask,
  cleanDatabase,
} from "@/__tests__/helpers/test-helpers.js";

describe("Tenant Isolation", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let tenantA: { token: string; id: string; projectId?: string };
  let tenantB: { token: string; id: string; projectId?: string };

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
  });

  beforeAll(async () => {
    await cleanDatabase();

    // Create Tenant A
    const authA = await createAuthenticatedUser(app, {
      email: "userA@example.com",
      tenantName: "Tenant A",
    });
    tenantA = { token: authA.accessToken, id: authA.tenantId };

    // Create Tenant B
    const authB = await createSecondTenant(app, "userB");
    tenantB = { token: authB.accessToken, id: authB.tenantId };
  });

  it("should prevent Tenant B from reading Tenant A's projects", async () => {
    const projectA = await seedProject(app, tenantA.token, {
      name: "Project A",
    });
    tenantA.projectId = projectA.id;

    // Tenant A can read it
    const responseA = await app.inject({
      method: "GET",
      url: `/api/v1/projects/${projectA.id}`,
      headers: {
        Authorization: `Bearer ${tenantA.token}`,
        "X-Tenant-ID": tenantA.id,
      },
    });
    expect(responseA.statusCode).toBe(200);

    // Tenant B cannot read it
    const responseB = await app.inject({
      method: "GET",
      url: `/api/v1/projects/${projectA.id}`,
      headers: {
        Authorization: `Bearer ${tenantB.token}`,
        "X-Tenant-ID": tenantB.id,
      },
    });

    // Returns 404 instead of 403 to prevent enumeration
    expect(responseB.statusCode).toBe(404);
  });

  it("should prevent Tenant B from updating Tenant A's tasks", async () => {
    const taskA = await seedTask(app, tenantA.token, tenantA.projectId!);

    const responseB = await app.inject({
      method: "PATCH",
      url: `/api/v1/tasks/${taskA.id}`,
      payload: { status: "completed" },
      headers: {
        Authorization: `Bearer ${tenantB.token}`,
        "X-Tenant-ID": tenantB.id,
      },
    });

    expect(responseB.statusCode).toBe(404);
  });

  it("should reject forged tenant headers (user not in tenant)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/projects",
      headers: {
        Authorization: `Bearer ${tenantA.token}`,
        "X-Tenant-ID": tenantB.id, // Forging Tenant B's ID
      },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("FORBIDDEN");
  });

  it("should only list projects belonging to the current tenant", async () => {
    // Tenant B creates a project
    await seedProject(app, tenantB.token, { name: "Project B" });

    // List Tenant A's projects
    const responseA = await app.inject({
      method: "GET",
      url: "/api/v1/projects",
      headers: {
        Authorization: `Bearer ${tenantA.token}`,
        "X-Tenant-ID": tenantA.id,
      },
    });

    expect(responseA.statusCode).toBe(200);
    const dataA = responseA.json().data.items;
    // Should only see Project A
    expect(dataA.some((p: { name: string }) => p.name === "Project A")).toBe(
      true,
    );
    expect(dataA.some((p: { name: string }) => p.name === "Project B")).toBe(
      false,
    );

    // List Tenant B's projects
    const responseB = await app.inject({
      method: "GET",
      url: "/api/v1/projects",
      headers: {
        Authorization: `Bearer ${tenantB.token}`,
        "X-Tenant-ID": tenantB.id,
      },
    });

    expect(responseB.statusCode).toBe(200);
    const dataB = responseB.json().data.items;
    // Should only see Project B
    expect(dataB.some((p: { name: string }) => p.name === "Project B")).toBe(
      true,
    );
    expect(dataB.some((p: { name: string }) => p.name === "Project A")).toBe(
      false,
    );
  });

  it("should prevent Tenant B from deleting or modifying Tenant A's RFIs", async () => {
    // Tenant A creates an RFI
    const rfiResponse = await app.inject({
      method: "POST",
      url: "/api/v1/rfis",
      payload: {
        projectId: tenantA.projectId!,
        subject: "Tenant A Foundation RFI",
        question: "Is rebar grade 60 approved?",
        dateRequired: new Date(Date.now() + 86400000).toISOString(),
      },
      headers: {
        Authorization: `Bearer ${tenantA.token}`,
        "X-Tenant-ID": tenantA.id,
      },
    });
    expect(rfiResponse.statusCode).toBe(201);
    const rfiId = rfiResponse.json().data.id;

    // Tenant B attempts to delete Tenant A's RFI
    const deleteAttempt = await app.inject({
      method: "DELETE",
      url: `/api/v1/rfis/${rfiId}`,
      headers: {
        Authorization: `Bearer ${tenantB.token}`,
        "X-Tenant-ID": tenantB.id,
      },
    });
    expect(deleteAttempt.statusCode).toBe(404);

    // Tenant B attempts to submit Tenant A's RFI
    const submitAttempt = await app.inject({
      method: "POST",
      url: `/api/v1/rfis/${rfiId}/submit`,
      headers: {
        Authorization: `Bearer ${tenantB.token}`,
        "X-Tenant-ID": tenantB.id,
      },
    });
    expect(submitAttempt.statusCode).toBe(404);
  });

  it("should prevent Tenant B from deleting or modifying Tenant A's permits", async () => {
    // Tenant A creates a permit
    const permitResponse = await app.inject({
      method: "POST",
      url: "/api/v1/permits",
      payload: {
        projectId: tenantA.projectId!,
        permitType: "Building",
        permitNumber: "PERM-TENANT-A-001",
      },
      headers: {
        Authorization: `Bearer ${tenantA.token}`,
        "X-Tenant-ID": tenantA.id,
      },
    });
    expect(permitResponse.statusCode).toBe(201);
    const permitId = permitResponse.json().data.id;

    // Tenant B attempts to approve/update Tenant A's permit
    const approveAttempt = await app.inject({
      method: "POST",
      url: `/api/v1/permits/${permitId}/approve`,
      payload: {
        permitNumber: "FORGED-001",
      },
      headers: {
        Authorization: `Bearer ${tenantB.token}`,
        "X-Tenant-ID": tenantB.id,
      },
    });
    expect(approveAttempt.statusCode).toBe(400); // INVALID_STATE or 404
  });
});
