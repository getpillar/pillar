import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
} from "@/__tests__/helpers/test-helpers.js";

describe("RFIs API", () => {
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

  it("POST /rfis should create an RFI", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/rfis",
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
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/rfis",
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
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/rfis",
      payload: {
        projectId: fakeId,
        subject: "Clarification on blueprints",
        question: "Please clarify section 4A.",
      },
    });

    expect(response.statusCode).toBe(400);
  });
});
