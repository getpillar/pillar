import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  createTestApp,
  createAuthenticatedUser,
  seedProject,
  cleanDatabase,
} from "../helpers/test-helpers.js";

describe("Permits API", () => {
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

  it("POST /permits should create a permit", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/permits",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId,
        permitType: "Building Permit",
        permitNumber: "BP-2024-001",
        expiresAt: new Date(Date.now() + 86400000 * 365).toISOString(),
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.permitNumber).toBe("BP-2024-001");
    expect(data).toHaveProperty("status", "pending");
    expect(data).toHaveProperty("createdAt");
    expect(new Date(data.createdAt).getTime()).not.toBeNaN();
  });

  it("POST /permits should return 400 if permitType is missing", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/permits",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId,
        permitNumber: "BP-2024-001",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /permits should return 404 for invalid project ID", async () => {
    const fakeId = "00000000-0000-0000-0000-000000000000";
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/permits",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId: fakeId,
        permitType: "Building Permit",
        permitNumber: "BP-2024-001",
      },
    });

    expect(response.statusCode).toBe(404);
  });
});
