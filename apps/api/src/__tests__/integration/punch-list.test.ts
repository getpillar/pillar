import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
  createAuthenticatedUser,
  seedProject,
} from "@/__tests__/helpers/test-helpers.js";

describe("Punch List API Integration Suite", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;
  let projectId: string;

  let otherToken: string;
  let otherProjectId: string;

  let createdPunchId: string;

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
    token = ctx.token;
    projectId = ctx.projectId;

    const otherUser = await createAuthenticatedUser(app);
    otherToken = otherUser.accessToken;
    const otherProj = await seedProject(app, otherToken);
    otherProjectId = otherProj.id;
  });

  it("POST /api/v1/punch-list should create a punch list item with auto-sequence", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/punch-list",
      payload: {
        projectId,
        title: "Drywall patch required in Corridor 204",
        description: "Small indentation near fire alarm strobe",
        category: "finish",
        priority: "medium",
        location: "Level 2, Corridor 204",
        floor: "2",
        room: "Corridor",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.id).toBeDefined();
    expect(data.projectId).toBe(projectId);
    expect(data.title).toBe("Drywall patch required in Corridor 204");
    expect(data.itemNumber).toMatch(/^PL-\d+$/);
    expect(data.status).toBe("open");

    createdPunchId = data.id;
  });

  it("POST /api/v1/punch-list should return 400 when title is missing", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/punch-list",
      payload: {
        projectId,
        category: "finish",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("GET /api/v1/punch-list/projects/:projectId should list punch items with filter options", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/punch-list/projects/${projectId}?status=open`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(Array.isArray(data)).toBe(true);
    expect(
      data.some((item: { id: string }) => item.id === createdPunchId),
    ).toBe(true);
  });

  it("GET /api/v1/punch-list/:id should retrieve single punch item details", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/punch-list/${createdPunchId}`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.id).toBe(createdPunchId);
    expect(data.title).toBe("Drywall patch required in Corridor 204");
  });

  it("PATCH /api/v1/punch-list/:id should update status to in_progress", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "PATCH",
      url: `/api/v1/punch-list/${createdPunchId}`,
      payload: {
        status: "in_progress",
        notes: "Assigned to drywall contractor for remediation",
      },
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.status).toBe("in_progress");
  });

  it("POST /api/v1/punch-list/:id/resolve should resolve punch item", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/punch-list/${createdPunchId}/resolve`,
      payload: {
        resolution: "Drywall mudded, sanded, and repainted to match spec",
      },
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.status).toBe("resolved");
    expect(data.resolutionNotes).toBe(
      "Drywall mudded, sanded, and repainted to match spec",
    );
  });

  it("POST /api/v1/punch-list/:id/verify should mark punch item verified", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/punch-list/${createdPunchId}/verify`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.status).toBe("verified");
  });

  it("should enforce tenant isolation (cross-tenant access returns 404 or empty)", async () => {
    const getResponse = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/punch-list/${createdPunchId}`,
    });
    expect(getResponse.statusCode).toBe(404);

    const listResponse = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/punch-list/projects/${otherProjectId}`,
    });
    expect(listResponse.statusCode).toBe(200);
    const { data } = listResponse.json();
    expect(
      data.some((item: { id: string }) => item.id === createdPunchId),
    ).toBe(false);
  });

  it("DELETE /api/v1/punch-list/:id should soft-delete punch item", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "DELETE",
      url: `/api/v1/punch-list/${createdPunchId}`,
    });

    expect(response.statusCode).toBe(204);

    const getAfterDelete = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/punch-list/${createdPunchId}`,
    });
    expect(getAfterDelete.statusCode).toBe(404);
  });
});
