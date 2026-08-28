import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
  createAuthenticatedUser,
  seedProject,
} from "@/__tests__/helpers/test-helpers.js";

describe("Inspections API Integration Suite", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;
  let projectId: string;

  let otherToken: string;
  let otherProjectId: string;

  let createdInspectionId: string;

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
    token = ctx.token;
    projectId = ctx.projectId;

    // Create a second tenant to verify strict multi-tenant isolation
    const otherUser = await createAuthenticatedUser(app);
    otherToken = otherUser.accessToken;
    const otherProj = await seedProject(app, otherToken);
    otherProjectId = otherProj.id;
  });

  it("POST /api/v1/inspections should create a scheduled inspection with auto-generated sequence", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/inspections",
      payload: {
        projectId,
        inspectionType: "structural",
        title: "Foundation Pre-Pour Inspection",
        description: "Verify rebar placement and formwork integrity",
        scheduledDate: new Date().toISOString(),
        location: "Building A, Grid 1-4",
        inspectorName: "Bob City Inspector",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.id).toBeDefined();
    expect(data.projectId).toBe(projectId);
    expect(data.title).toBe("Foundation Pre-Pour Inspection");
    expect(data.inspectionType).toBe("structural");
    expect(data.status).toBe("scheduled");
    expect(data.inspectionNumber).toMatch(/^INS-\d+$/);

    createdInspectionId = data.id;
  });

  it("POST /api/v1/inspections should return 400 on invalid inspection type", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/inspections",
      payload: {
        projectId,
        inspectionType: "invalid_type",
        title: "Bad Inspection",
        scheduledDate: new Date().toISOString(),
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("GET /api/v1/inspections/projects/:projectId should list inspections for project", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/inspections/projects/${projectId}`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.length).toBeGreaterThanOrEqual(1);
    expect(data.some((i: { id: string }) => i.id === createdInspectionId)).toBe(
      true,
    );
  });

  it("GET /api/v1/inspections/:id should retrieve single inspection details", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/inspections/${createdInspectionId}`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.id).toBe(createdInspectionId);
    expect(data.title).toBe("Foundation Pre-Pour Inspection");
  });

  it("PATCH /api/v1/inspections/:id should update inspection details", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "PATCH",
      url: `/api/v1/inspections/${createdInspectionId}`,
      payload: {
        findings: "Rebar clearance verified at 3 inches",
        status: "in_progress",
      },
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.findings).toBe("Rebar clearance verified at 3 inches");
    expect(data.status).toBe("in_progress");
  });

  it("POST /api/v1/inspections/:id/complete should complete inspection with result", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/inspections/${createdInspectionId}/complete`,
      payload: {
        result: "pass",
        findings: "All items passed inspection with zero defects",
      },
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.status).toBe("passed");
    expect(data.result).toBe("pass");
  });

  it("should enforce tenant isolation (cross-tenant access returns 404 or empty)", async () => {
    // Attempt to access tenant A inspection with tenant B token
    const getResponse = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/inspections/${createdInspectionId}`,
    });
    expect(getResponse.statusCode).toBe(404);

    // List tenant B inspections and ensure tenant A items are not visible
    const listResponse = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/inspections/projects/${otherProjectId}`,
    });
    expect(listResponse.statusCode).toBe(200);
    const { data } = listResponse.json();
    expect(data.some((i: { id: string }) => i.id === createdInspectionId)).toBe(
      false,
    );
  });

  it("DELETE /api/v1/inspections/:id should soft-delete inspection", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "DELETE",
      url: `/api/v1/inspections/${createdInspectionId}`,
    });

    expect(response.statusCode).toBe(204);

    // Confirm it is no longer found
    const getAfterDelete = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/inspections/${createdInspectionId}`,
    });
    expect(getAfterDelete.statusCode).toBe(404);
  });
});
