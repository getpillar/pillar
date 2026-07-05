import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  createTestApp,
  createAuthenticatedUser,
  seedProject,
  cleanDatabase,
} from "../helpers/test-helpers.js";

describe("Projects API", () => {
  let app: FastifyInstance;
  let token: string;

  let projectId: string;

  beforeAll(async () => {
    const testApp = await createTestApp();
    app = testApp.app;
  });

  afterAll(async () => {
    await app.close();
  });

  beforeAll(async () => {
    await cleanDatabase();
    const auth = await createAuthenticatedUser(app);
    token = auth.accessToken;

    // Seed initial project
    const project = await seedProject(app, token);
    projectId = project.id;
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

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/projects?page=1&limit=1",
      headers: { Authorization: `Bearer ${token}` },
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
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/projects/${projectId}`,
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.id).toBe(projectId);
    expect(data.name).toBe("Test Project");
  });

  it("GET /projects/:id should return 404 for invalid ID", async () => {
    const fakeId = "00000000-0000-0000-0000-000000000000";
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/projects/${fakeId}`,
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(404);
  });

  it("POST /projects should create with valid data", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/projects",
      headers: { Authorization: `Bearer ${token}` },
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
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/projects",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectType: "commercial",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /projects should return 400 Validation Error if projectType is invalid", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/projects",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        name: "Bad Enum Project",
        projectType: "invalid_type",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("PATCH /projects/:id should update fields", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/projects/${projectId}`,
      headers: { Authorization: `Bearer ${token}` },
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

    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/projects/${project.id}`,
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(204);

    // Verify it's gone
    const getResponse = await app.inject({
      method: "GET",
      url: `/api/v1/projects/${project.id}`,
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(getResponse.statusCode).toBe(404);
  });
});
