import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  createTestApp,
  createAuthenticatedUser,
  seedProject,
  cleanDatabase,
} from "../helpers/test-helpers.js";

describe("Equipment API", () => {
  let app: FastifyInstance;
  let token: string;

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
    await seedProject(app, token);
  });

  it("POST /equipment should create equipment", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/equipment",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        assetTag: "EXC-001",
        name: "Excavator",
        model: "Cat 320",
        category: "heavy_equipment",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.assetTag).toBe("EXC-001");
    expect(data).toHaveProperty("status", "available");
    expect(data).toHaveProperty("createdAt");
    expect(new Date(data.createdAt).getTime()).not.toBeNaN();
  });

  it("POST /equipment should return 400 if assetTag is missing", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/equipment",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        name: "Excavator",
        model: "Cat 320",
        category: "heavy_equipment",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });
});
