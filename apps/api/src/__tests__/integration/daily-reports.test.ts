import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
} from "@/__tests__/helpers/test-helpers.js";

describe("Daily Reports API", () => {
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

  it("POST /daily-reports should create a daily report", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/daily-reports",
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
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/daily-reports",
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
