import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
  createAuthenticatedUser,
  seedProject,
} from "@/__tests__/helpers/test-helpers.js";

describe("Labor & Workforce API Integration Suite", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;
  let projectId: string;

  let otherToken: string;
  let otherProjectId: string;

  let createdWorkerId: string;
  let createdShiftId: string;
  let createdTimecardId: string;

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

  it("POST /api/v1/workers should create a new worker profile", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/workers",
      payload: {
        name: "Carlos Rodriguez",
        email: `carlos-${Date.now()}@example.com`,
        phone: "+15551234567",
        trade: "Electrical",
        role: "Journeyman Electrician",
        hourlyRate: 65,
        isActive: true,
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.id).toBeDefined();
    expect(data.name).toBe("Carlos Rodriguez");
    expect(data.trade).toBe("Electrical");

    createdWorkerId = data.id;
  });

  it("GET /api/v1/workers should list active workers", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: "/api/v1/workers",
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.some((w: { id: string }) => w.id === createdWorkerId)).toBe(
      true,
    );
  });

  it("GET /api/v1/workers/:id should retrieve single worker details", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/workers/${createdWorkerId}`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.id).toBe(createdWorkerId);
    expect(data.name).toBe("Carlos Rodriguez");
  });

  it("PATCH /api/v1/workers/:id should update worker profile details", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "PATCH",
      url: `/api/v1/workers/${createdWorkerId}`,
      payload: {
        hourlyRate: 70,
        notes: "Certified high-voltage specialist",
      },
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(Number(data.hourlyRate)).toBe(70);
  });

  it("POST /api/v1/shifts should schedule a worker shift on a project", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/shifts",
      payload: {
        workerId: createdWorkerId,
        projectId,
        shiftDate: "2026-09-01",
        startTime: "07:00",
        endTime: "15:30",
        role: "Electrical Rough-In",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.id).toBeDefined();
    expect(data.workerId).toBe(createdWorkerId);
    expect(data.projectId).toBe(projectId);

    createdShiftId = data.id;
  });

  it("GET /api/v1/shifts/projects/:projectId should list project shift schedule", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/shifts/projects/${projectId}`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.some((s: { id: string }) => s.id === createdShiftId)).toBe(
      true,
    );
  });

  it("POST /api/v1/timecards/clock-in should record clock-in entry", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/timecards/clock-in",
      payload: {
        projectId,
        workerId: createdWorkerId,
        clockIn: new Date().toISOString(),
        location: "Building 1 Main Panel",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.id).toBeDefined();
    expect(data.workerId).toBe(createdWorkerId);
    expect(data.clockIn).toBeDefined();

    createdTimecardId = data.id;
  });

  it("POST /api/v1/timecards/clock-out/:entryId should record clock-out", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/timecards/clock-out/${createdTimecardId}`,
      payload: {
        clockOut: new Date().toISOString(),
        summaryNotes: "Completed rough-in on circuits 1-12",
      },
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.clockOut).toBeDefined();
  });

  it("should enforce tenant isolation (cross-tenant access returns 404 or empty)", async () => {
    const getWorkerResp = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/workers/${createdWorkerId}`,
    });
    expect(getWorkerResp.statusCode).toBe(404);

    const listWorkersResp = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: "/api/v1/workers",
    });
    expect(listWorkersResp.statusCode).toBe(200);
    const { data } = listWorkersResp.json();
    expect(data.some((w: { id: string }) => w.id === createdWorkerId)).toBe(
      false,
    );

    const listShiftsResp = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/shifts/projects/${otherProjectId}`,
    });
    expect(listShiftsResp.statusCode).toBe(200);
    expect(
      listShiftsResp
        .json()
        .data.some((s: { id: string }) => s.id === createdShiftId),
    ).toBe(false);

    const crossTenantClockOut = await injectAuthenticated(app, otherToken, {
      method: "POST",
      url: `/api/v1/timecards/clock-out/${createdTimecardId}`,
      payload: {
        clockOut: new Date().toISOString(),
      },
    });
    expect(crossTenantClockOut.statusCode).toBe(404);
  });

  it("DELETE /api/v1/workers/:id should soft-delete worker profile", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "DELETE",
      url: `/api/v1/workers/${createdWorkerId}`,
    });

    expect(response.statusCode).toBe(204);

    const getAfterDelete = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/workers/${createdWorkerId}`,
    });
    expect(getAfterDelete.statusCode).toBe(404);
  });
});
