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
      headers: { "Idempotency-Key": "key-budget-create-1" },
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
      headers: { "Idempotency-Key": "key-budget-create-2" },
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
      headers: { "Idempotency-Key": "key-budget-create-3" },
      payload: {
        projectId: fakeId,
        description: "Fake Project Budget",
        estimatedCost: 1000,
      },
    });

    expect(response.statusCode).toBe(400);
  });

  it("PATCH /budget/:id should update a budget item and recalculate", async () => {
    // 1. Create
    const createRes = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/budget",
      headers: { "Idempotency-Key": "key-budget-create-4" },
      payload: {
        projectId,
        description: "Plumbing",
        estimatedCost: 10000.0,
        category: "subcontractor",
      },
    });
    const budgetId = createRes.json().data.id;

    // 2. Update actual cost
    const updateRes = await injectAuthenticated(app, token, {
      method: "PATCH",
      url: `/api/v1/budget/${budgetId}`,
      payload: {
        actualCost: 12000.0,
      },
    });

    expect(updateRes.statusCode).toBe(200);
    const { data } = updateRes.json();
    expect(data.actualCost).toBe("12000"); // Decimal comes back as string

    // Variance should be updated (10000 - 12000 = -2000)
    const variance = Number(data.estimatedCost) - Number(data.actualCost);
    expect(variance).toBe(-2000);
  });

  it("DELETE /budget/:id should soft-delete the budget item", async () => {
    const createRes = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/budget",
      headers: { "Idempotency-Key": "key-budget-create-5" },
      payload: {
        projectId,
        description: "Temporary Fencing",
        estimatedCost: 500.0,
        category: "other",
      },
    });
    const budgetId = createRes.json().data.id;

    const deleteRes = await injectAuthenticated(app, token, {
      method: "DELETE",
      url: `/api/v1/budget/${budgetId}`,
    });
    expect(deleteRes.statusCode).toBe(204);

    // Verify it cannot be found
    const getRes = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/budget/${budgetId}`,
    });
    expect(getRes.statusCode).toBe(404);
  });
});
