import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
  createAuthenticatedUser,
  seedProject,
} from "@/__tests__/helpers/test-helpers.js";

describe("Properties & Units Hierarchy API Integration Suite", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;
  let projectId: string;

  let otherToken: string;
  let otherProjectId: string;

  let createdTowerId: string;
  let createdFloorId: string;
  let createdUnitId: string;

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

  it("POST /api/v1/projects/:projectId/towers should create a tower", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/projects/${projectId}/towers`,
      payload: {
        name: "North Residential Tower",
        totalFloors: 15,
        type: "residential",
        status: "planning",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.id).toBeDefined();
    expect(data.name).toBe("North Residential Tower");
    expect(data.totalFloors).toBe(15);
    expect(data.type).toBe("residential");
    expect(data.status).toBe("planning");

    createdTowerId = data.id;
  });

  it("GET /api/v1/projects/:projectId/towers should list towers for project", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/projects/${projectId}/towers`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.some((t: { id: string }) => t.id === createdTowerId)).toBe(
      true,
    );
  });

  it("POST /api/v1/towers/:towerId/floors should create a floor under tower", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/towers/${createdTowerId}/floors`,
      payload: {
        floorNumber: 2,
        name: "Level 2 Residential",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.id).toBeDefined();
    expect(data.towerId).toBe(createdTowerId);
    expect(data.floorNumber).toBe(2);

    createdFloorId = data.id;
  });

  it("POST /api/v1/floors/:floorId/units should create a unit under floor", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/floors/${createdFloorId}/units`,
      payload: {
        unitNumber: "201",
        unitType: "2B_2BA",
        builtUpArea: 1150.5,
        carpetArea: 950.0,
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.id).toBeDefined();
    expect(data.floorId).toBe(createdFloorId);
    expect(data.unitNumber).toBe("201");
    expect(data.status).toBe("available");

    createdUnitId = data.id;
  });

  it("GET /api/v1/units/:unitId should retrieve unit details", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/units/${createdUnitId}`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.id).toBe(createdUnitId);
    expect(data.unitNumber).toBe("201");
  });

  it("PATCH /api/v1/units/:unitId should update unit status and metadata", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "PATCH",
      url: `/api/v1/units/${createdUnitId}`,
      payload: {
        status: "reserved",
        facingDirection: "North-East",
      },
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.status).toBe("reserved");
  });

  it("should enforce tenant isolation (cross-tenant access returns 404 or empty)", async () => {
    const getTowerResp = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/towers/${createdTowerId}`,
    });
    expect(getTowerResp.statusCode).toBe(404);

    const listTowersResp = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/projects/${otherProjectId}/towers`,
    });
    expect(listTowersResp.statusCode).toBe(200);
    const { data } = listTowersResp.json();
    expect(data.some((t: { id: string }) => t.id === createdTowerId)).toBe(
      false,
    );
  });

  it("DELETE /api/v1/units/:unitId should delete unit", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "DELETE",
      url: `/api/v1/units/${createdUnitId}`,
    });

    expect(response.statusCode).toBe(204);

    const getAfterDelete = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/units/${createdUnitId}`,
    });
    expect(getAfterDelete.statusCode).toBe(404);
  });
});
