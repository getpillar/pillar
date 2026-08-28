import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
  createAuthenticatedUser,
  seedProject,
} from "@/__tests__/helpers/test-helpers.js";

describe("Submittals API Integration Suite", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;
  let projectId: string;

  let otherToken: string;
  let otherProjectId: string;

  let createdSubmittalId: string;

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

  it("POST /api/v1/submittals should create a draft submittal with auto-sequence", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/submittals",
      payload: {
        projectId,
        title: "Structural Steel Shop Drawings",
        description: "Fabrication drawings for primary moment frames",
        specSection: "05 12 00",
        submittalType: "shop_drawing",
        packageNumber: "PKG-05-01",
        leadTimeWeeks: 6,
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.id).toBeDefined();
    expect(data.projectId).toBe(projectId);
    expect(data.title).toBe("Structural Steel Shop Drawings");
    expect(data.submittalNumber).toMatch(/^SUB-\d+$/);
    expect(data.status).toBe("draft");

    createdSubmittalId = data.id;
  });

  it("POST /api/v1/submittals should return 400 if required fields are missing", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/submittals",
      payload: {
        projectId,
        description: "Missing title and specSection",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("GET /api/v1/submittals/projects/:projectId should list submittals for project", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/submittals/projects/${projectId}`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.some((s: { id: string }) => s.id === createdSubmittalId)).toBe(
      true,
    );
  });

  it("GET /api/v1/submittals/:id should retrieve single submittal details", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/submittals/${createdSubmittalId}`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.id).toBe(createdSubmittalId);
    expect(data.specSection).toBe("05 12 00");
  });

  it("PATCH /api/v1/submittals/:id should update submittal description and notes", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "PATCH",
      url: `/api/v1/submittals/${createdSubmittalId}`,
      payload: {
        description: "Updated fabrication drawings with revision delta",
      },
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.description).toBe(
      "Updated fabrication drawings with revision delta",
    );
  });

  it("POST /api/v1/submittals/:id/submit should transition submittal to submitted status", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/submittals/${createdSubmittalId}/submit`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.status).toBe("submitted");
  });

  it("should enforce tenant isolation (cross-tenant access returns 404 or empty)", async () => {
    const getResponse = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/submittals/${createdSubmittalId}`,
    });
    expect(getResponse.statusCode).toBe(404);

    const listResponse = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/submittals/projects/${otherProjectId}`,
    });
    expect(listResponse.statusCode).toBe(200);
    const { data } = listResponse.json();
    expect(data.some((s: { id: string }) => s.id === createdSubmittalId)).toBe(
      false,
    );
  });

  it("DELETE /api/v1/submittals/:id should soft-delete submittal", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "DELETE",
      url: `/api/v1/submittals/${createdSubmittalId}`,
    });

    expect(response.statusCode).toBe(204);

    const getAfterDelete = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/submittals/${createdSubmittalId}`,
    });
    expect(getAfterDelete.statusCode).toBe(404);
  });
});
