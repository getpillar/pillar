import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
} from "@/__tests__/helpers/test-helpers.js";

describe("Permits API", () => {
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

  it("POST /permits should create a permit", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/permits",
      payload: {
        projectId,
        permitType: "Building Permit",
        permitNumber: "BP-2024-001",
        expiresAt: new Date(Date.now() + 86400000 * 365).toISOString(),
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.permitNumber).toBe("BP-2024-001");
    expect(data).toHaveProperty("status", "pending");
    expect(data).toHaveProperty("createdAt");
    expect(new Date(data.createdAt).getTime()).not.toBeNaN();
  });

  it("POST /permits should return 400 if permitType is missing", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/permits",
      payload: {
        projectId,
        permitNumber: "BP-2024-001",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /permits should return 404 for invalid project ID", async () => {
    const fakeId = "00000000-0000-0000-0000-000000000000";
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/permits",
      payload: {
        projectId: fakeId,
        permitType: "Building Permit",
        permitNumber: "BP-2024-001",
      },
    });

    expect(response.statusCode).toBe(404);
  });
});
