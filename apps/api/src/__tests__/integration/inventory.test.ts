import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
  createAuthenticatedUser,
  seedProject,
} from "@/__tests__/helpers/test-helpers.js";

describe("Inventory & Material Tracking API Integration Suite", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;
  let projectId: string;

  let otherToken: string;
  let otherProjectId: string;

  let createdMaterialId: string;

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
    token = ctx.token;
    projectId = ctx.projectId;

    const otherUser = await createAuthenticatedUser(app);
    otherToken = otherUser.accessToken;
    const otherProj = await seedProject(app, otherToken);
    otherProjectId = otherProj.id;
  });

  it("POST /api/v1/materials should create an inventory material item", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/materials",
      payload: {
        projectId,
        sku: `SKU-STEEL-${Date.now()}`,
        name: "5/8-inch Grade 60 Rebar (20ft)",
        category: "Structural Steel",
        unitOfMeasure: "pieces",
        minimumStock: 100,
        unitCost: 18.5,
        storageLocation: "Yard B, Bay 4",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.id).toBeDefined();
    expect(data.projectId).toBe(projectId);
    expect(data.name).toBe("5/8-inch Grade 60 Rebar (20ft)");
    expect(data.unitOfMeasure).toBe("pieces");

    createdMaterialId = data.id;
  });

  it("GET /api/v1/materials/projects/:projectId should list inventory materials", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/materials/projects/${projectId}`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.some((m: { id: string }) => m.id === createdMaterialId)).toBe(
      true,
    );
  });

  it("GET /api/v1/materials/:id should retrieve single material details", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/materials/${createdMaterialId}`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.id).toBe(createdMaterialId);
    expect(data.category).toBe("Structural Steel");
  });

  it("PATCH /api/v1/materials/:id should update material details", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "PATCH",
      url: `/api/v1/materials/${createdMaterialId}`,
      payload: {
        storageLocation: "Yard A, Bay 1",
        minimumStock: 150,
      },
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.storageLocation).toBe("Yard A, Bay 1");
    expect(Number(data.minimumStock)).toBe(150);
  });

  it("POST /api/v1/materials/:id/transactions should record material delivery transaction", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/materials/${createdMaterialId}/transactions`,
      payload: {
        materialItemId: createdMaterialId,
        transactionType: "delivery",
        quantity: 250,
        unitCost: 18.5,
        referenceNumber: "BOL-9921",
        notes: "Delivered by Pacific Steel",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.id).toBeDefined();
    expect(Number(data.quantity)).toBe(250);
  });

  it("GET /api/v1/materials/projects/:projectId/summary should return inventory value and totals", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/materials/projects/${projectId}/summary`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data).toHaveProperty("totalItems");
    expect(data).toHaveProperty("totalValue");
  });

  it("should enforce tenant isolation (cross-tenant access returns 404 or empty)", async () => {
    const getMaterialResp = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/materials/${createdMaterialId}`,
    });
    expect(getMaterialResp.statusCode).toBe(404);

    const listMaterialsResp = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/materials/projects/${otherProjectId}`,
    });
    expect(listMaterialsResp.statusCode).toBe(200);
    const { data } = listMaterialsResp.json();
    expect(data.some((m: { id: string }) => m.id === createdMaterialId)).toBe(
      false,
    );
  });

  it("DELETE /api/v1/materials/:id should soft-delete material", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "DELETE",
      url: `/api/v1/materials/${createdMaterialId}`,
    });

    expect(response.statusCode).toBe(204);

    const getAfterDelete = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/materials/${createdMaterialId}`,
    });
    expect(getAfterDelete.statusCode).toBe(404);
  });
});
