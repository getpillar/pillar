import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
} from "@/__tests__/helpers/test-helpers.js";

describe("Equipment API", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
    token = ctx.token;
  });

  it("POST /equipment should create equipment", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/equipment",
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
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/equipment",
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
