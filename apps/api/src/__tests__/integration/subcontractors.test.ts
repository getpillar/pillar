import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
} from "@/__tests__/helpers/test-helpers.js";

describe("Subcontractors API", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
    token = ctx.token;
  });

  it("POST /subcontractors should create a subcontractor", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/subcontractors",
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
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/subcontractors",
      payload: {
        trade: "Electrical",
        email: "contact@acme.example.com",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });
});
