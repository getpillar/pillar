import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  createTestApp,
  createAuthenticatedUser,
  seedProject,
  cleanDatabase,
} from "../helpers/test-helpers.js";

describe("Documents API", () => {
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

  it("POST /documents should create a document record", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/documents",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId,
        name: "Floor Plan v1",
        type: "blueprint",
        storagePath: "https://example.com/floorplan.pdf",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.name).toBe("Floor Plan v1");
    expect(data).toHaveProperty("createdAt");
    expect(new Date(data.createdAt).getTime()).not.toBeNaN();
  });

  it("POST /documents should return 400 if name is missing", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/documents",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId,
        type: "blueprint",
        storagePath: "https://example.com/floorplan.pdf",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /documents should return 404 for invalid project ID", async () => {
    const fakeId = "00000000-0000-0000-0000-000000000000";
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/documents",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId: fakeId,
        name: "Floor Plan v1",
        type: "blueprint",
        storagePath: "https://example.com/floorplan.pdf",
      },
    });

    expect(response.statusCode).toBe(404);
  });
});
