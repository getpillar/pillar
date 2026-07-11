import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
} from "@/__tests__/helpers/test-helpers.js";

describe("Budget API", () => {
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

  it("POST /budget should create a budget item", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/budget",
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
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/budget",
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
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/budget",
      payload: {
        projectId: fakeId,
        description: "Fake Project Budget",
        estimatedCost: 1000,
      },
    });

    expect(response.statusCode).toBe(400);
  });
});
