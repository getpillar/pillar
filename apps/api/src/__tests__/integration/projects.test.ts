import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
  seedProject,
} from "@/__tests__/helpers/test-helpers.js";

describe("Projects API", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;
  let projectId: string;

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
    token = ctx.token;
    projectId = ctx.projectId;
  });

  it("GET /projects should return 401 Unauthorized without token", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/projects",
    });
    expect(response.statusCode).toBe(401);
  });

  it("GET /projects should list projects with pagination", async () => {
    // Seed another
    await seedProject(app, token, { name: "Project 2" });

    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: "/api/v1/projects?page=1&limit=1",
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    const meta = data.meta;
    expect(Array.isArray(data.items)).toBe(true);
    // Limit is 1, so it should return exactly 1
    expect(data.items.length).toBe(1);
    expect(meta.page).toBe(1);
    expect(meta.totalPages).toBeGreaterThanOrEqual(2);

    // Strict Data Shape Assertion
    const projectItem = data.items[0];
    expect(projectItem).toHaveProperty("id");
    expect(projectItem).toHaveProperty("name");
    expect(projectItem).toHaveProperty("status");
    expect(projectItem).toHaveProperty("createdAt");
    // Ensure dates are valid ISO strings
    expect(new Date(projectItem.createdAt).getTime()).not.toBeNaN();
  });

  it("GET /projects/:id should return single project", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/projects/${projectId}`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.id).toBe(projectId);
    expect(data.name).toBe("Test Project");
  });

  it("GET /projects/:id should return 404 for invalid ID", async () => {
    const fakeId = "00000000-0000-0000-0000-000000000000";
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/projects/${fakeId}`,
    });

    expect(response.statusCode).toBe(404);
  });

  it("POST /projects should create with valid data", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/projects",
      payload: {
        name: "New Project",
        projectType: "commercial",
        status: "active",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.name).toBe("New Project");
    expect(data.projectType).toBe("commercial");
  });

  it("POST /projects should return 400 Validation Error if name is missing", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/projects",
      payload: {
        projectType: "commercial",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /projects should return 400 Validation Error if projectType is invalid", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/projects",
      payload: {
        name: "Bad Enum Project",
        projectType: "invalid_type",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("PATCH /projects/:id should update fields", async () => {
    const project = await seedProject(app, token, {
      name: "Project To Update",
    });

    const response = await injectAuthenticated(app, token, {
      method: "PATCH",
      url: `/api/v1/projects/${project.id}`,
      payload: {
        name: "Updated Project",
      },
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.name).toBe("Updated Project");
  });

  it("DELETE /projects/:id should delete the project", async () => {
    const project = await seedProject(app, token, { name: "To Delete" });

    const response = await injectAuthenticated(app, token, {
      method: "DELETE",
      url: `/api/v1/projects/${project.id}`,
    });

    expect(response.statusCode).toBe(204);

    // Verify it's gone
    const getResponse = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/projects/${project.id}`,
    });

    expect(getResponse.statusCode).toBe(404);
  });

  it("GET /projects/:id/dashboard should return 401 Unauthorized without token", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/projects/${projectId}/dashboard`,
    });
    expect(response.statusCode).toBe(401);
  });

  it("GET /projects/:id/dashboard should return dashboard summary for valid project", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/projects/${projectId}/dashboard`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.id).toBe(projectId);
    expect(data.name).toBe("Test Project");
    expect(data).toHaveProperty("progress");
    expect(data).toHaveProperty("budgetSpent");
    expect(data).toHaveProperty("budgetTotal");
    expect(data).toHaveProperty("tasksCompleted");
    expect(data).toHaveProperty("tasksTotal");
  });

  it("GET /projects/:id/dashboard should return 404 for non-existent project", async () => {
    const fakeId = "00000000-0000-0000-0000-000000000000";
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/projects/${fakeId}/dashboard`,
    });

    expect(response.statusCode).toBe(404);
  });

  it("GET /projects/:id/health should return 401 Unauthorized without token", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/projects/${projectId}/health`,
    });
    expect(response.statusCode).toBe(401);
  });

  it("GET /projects/:id/health should return health metrics for valid project", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/projects/${projectId}/health`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data).toHaveProperty("score");
    expect(data).toHaveProperty("status");
    expect(data).toHaveProperty("metrics");
    expect(data.metrics).toHaveProperty("tasks");
    expect(data.metrics).toHaveProperty("budget");
    expect(data.metrics).toHaveProperty("rfis");
    expect(data.metrics).toHaveProperty("safety");
  });

  it("GET /projects/:id/health should return 404 for non-existent project", async () => {
    const fakeId = "00000000-0000-0000-0000-000000000000";
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/projects/${fakeId}/health`,
    });

    expect(response.statusCode).toBe(404);
  });
});
