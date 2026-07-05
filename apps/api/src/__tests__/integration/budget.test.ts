import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  createTestApp,
  createAuthenticatedUser,
  seedProject,
  cleanDatabase,
} from "../helpers/test-helpers.js";

describe("Budget API", () => {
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
    const project = await seedProject(app, token);
    projectId = project.id;
  });

  it("POST /budget should create a budget item", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/budget",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId,
        description: "Concrete Work",
        estimatedCost: 50000.0,
        category: "materials",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.description).toBe("Concrete Work");
    expect(data).toHaveProperty("estimatedCost", "50000");
    expect(data).toHaveProperty("createdAt");
    expect(new Date(data.createdAt).getTime()).not.toBeNaN();
  });

  it("POST /budget should return 400 if description is missing", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/budget",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId,
        estimatedCost: 50000.0,
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /budget should return 404 for invalid project ID", async () => {
    const fakeId = "00000000-0000-0000-0000-000000000000";
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/budget",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId: fakeId,
        description: "Fake Project Budget",
        estimatedCost: 1000,
      },
    });

    expect(response.statusCode).toBe(400);
  });
});
