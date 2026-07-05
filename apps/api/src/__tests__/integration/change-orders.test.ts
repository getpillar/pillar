import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  createTestApp,
  createAuthenticatedUser,
  seedProject,
  cleanDatabase,
} from "../helpers/test-helpers.js";

describe("Change Orders API", () => {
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

  it("POST /change-orders should create a change order", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/change-orders",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId,
        title: "Additional window framing",
        description: "Owner requested another window on south wall.",
        costImpact: 2500,
        daysImpact: 2,
        status: "draft",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.title).toBe("Additional window framing");
    expect(data).toHaveProperty("status", "draft");
    expect(data).toHaveProperty("createdAt");
    expect(new Date(data.createdAt).getTime()).not.toBeNaN();
  });

  it("POST /change-orders should return 400 if title is missing", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/change-orders",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId,
        description: "Owner requested another window on south wall.",
        costImpact: 2500,
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });
});
