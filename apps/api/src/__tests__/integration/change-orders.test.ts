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

  it("POST /change-orders/:id/items should add an item and update estimated cost", async () => {
    // 1. Create a draft CO
    const coRes = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/change-orders",
      payload: {
        projectId,
        title: "Test CO for Items",
      },
    });
    const coId = coRes.json().data.id;

    // 2. Add an item
    const itemRes = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/change-orders/${coId}/items`,
      payload: {
        category: "materials",
        description: "Drywall",
        quantity: 10,
        unitCost: 15.5,
      },
    });
    expect(itemRes.statusCode).toBe(201);

    // 3. Verify total estimated cost updated on CO (10 * 15.5 = 155)
    const getRes = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/change-orders/${coId}`,
    });
    const { data } = getRes.json();
    expect(data.estimatedCost).toBe("155");
    expect(data.items.length).toBe(1);
    expect(data.items[0].totalCost).toBe("155");
  });

  it("POST /change-orders/:id/submit should transition draft to submitted", async () => {
    const coRes = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/change-orders",
      payload: {
        projectId,
        title: "To Be Submitted",
      },
    });
    const coId = coRes.json().data.id;

    const submitRes = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/change-orders/${coId}/submit`,
    });
    expect(submitRes.statusCode).toBe(200);
    expect(submitRes.json().data.status).toBe("submitted");
  });
});
