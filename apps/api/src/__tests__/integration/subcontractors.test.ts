import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  createTestApp,
  createAuthenticatedUser,
  seedProject,
  cleanDatabase,
} from "../helpers/test-helpers.js";

describe("Subcontractors API", () => {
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

  it("POST /subcontractors should create a subcontractor", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/subcontractors",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        companyName: "Acme Electrical",
        trade: "Electrical",
        email: "contact@acme.example.com",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.companyName).toBe("Acme Electrical");
    expect(data.trade).toBe("Electrical");
    expect(data).toHaveProperty("createdAt");
    expect(new Date(data.createdAt).getTime()).not.toBeNaN();
  });

  it("POST /subcontractors should return 400 if companyName is missing", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/subcontractors",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        trade: "Electrical",
        email: "contact@acme.example.com",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });
});
