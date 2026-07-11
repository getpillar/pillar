import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
} from "@/__tests__/helpers/test-helpers.js";

describe("Change Orders API", () => {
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

  it("POST /change-orders should create a change order", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/change-orders",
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
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/change-orders",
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
