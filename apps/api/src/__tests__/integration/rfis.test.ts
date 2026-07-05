import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  createTestApp,
  createAuthenticatedUser,
  seedProject,
  cleanDatabase,
} from "../helpers/test-helpers.js";

describe("RFIs API", () => {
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

  it("POST /rfis should create an RFI", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/rfis",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId,
        subject: "Clarification on blueprints",
        question: "Please clarify section 4A.",
        priority: "high",
        dateRequired: new Date(Date.now() + 86400000).toISOString(),
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.subject).toBe("Clarification on blueprints");
    expect(data).toHaveProperty("status", "draft");
    expect(data).toHaveProperty("createdAt");
    expect(new Date(data.createdAt).getTime()).not.toBeNaN();
  });

  it("POST /rfis should return 400 if subject is missing", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/rfis",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId,
        question: "Please clarify section 4A.",
        priority: "high",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /rfis should return 404 for invalid project ID", async () => {
    const fakeId = "00000000-0000-0000-0000-000000000000";
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/rfis",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId: fakeId,
        subject: "Clarification on blueprints",
        question: "Please clarify section 4A.",
      },
    });

    expect(response.statusCode).toBe(400);
  });
});
