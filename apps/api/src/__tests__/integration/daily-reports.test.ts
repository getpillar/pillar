import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  createTestApp,
  createAuthenticatedUser,
  seedProject,
  cleanDatabase,
} from "../helpers/test-helpers.js";

describe("Daily Reports API", () => {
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

  it("POST /daily-reports should create a daily report", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/daily-reports",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId,
        reportDate: new Date().toISOString(),
        weather: "Sunny",
        temperature: 75,
        workSummary: "Foundation poured.",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.workSummary).toBe("Foundation poured.");
    expect(data.weather).toBe("Sunny");
    expect(data).toHaveProperty("createdAt");
    expect(new Date(data.createdAt).getTime()).not.toBeNaN();
  });

  it("POST /daily-reports should return 400 if reportDate is missing", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/daily-reports",
      headers: { Authorization: `Bearer ${token}` },
      payload: {
        projectId,
        weather: "Sunny",
        workSummary: "Foundation poured.",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });
});
