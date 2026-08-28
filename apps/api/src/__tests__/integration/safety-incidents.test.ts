import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
  createAuthenticatedUser,
  seedProject,
} from "@/__tests__/helpers/test-helpers.js";

describe("Safety Incidents API Integration Suite", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;
  let projectId: string;

  let otherToken: string;
  let otherProjectId: string;

  let createdIncidentId: string;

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

  it("POST /api/v1/safety-incidents should create an incident with auto-sequence", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/safety-incidents",
      payload: {
        projectId,
        title: "Tripping hazard identified near Scaffold B",
        description:
          "Extension cords were not properly taped down across walkway",
        incidentType: "near_miss",
        severity: "low",
        incidentDate: new Date().toISOString(),
        location: "East Elevation Scaffold",
        immediateAction: "Cords routed overhead with cord bridges",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.id).toBeDefined();
    expect(data.projectId).toBe(projectId);
    expect(data.incidentNumber).toMatch(/^SI-\d+$/);
    expect(data.incidentType).toBe("near_miss");
    expect(data.severity).toBe("low");
    expect(data.status).toBe("reported");

    createdIncidentId = data.id;
  });

  it("POST /api/v1/safety-incidents should return 400 on invalid incident type", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/safety-incidents",
      payload: {
        projectId,
        title: "Bad Incident",
        description: "Test",
        incidentType: "invalid_incident_type",
        incidentDate: new Date().toISOString(),
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("GET /api/v1/safety-incidents/projects/:projectId should list incidents for project", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/safety-incidents/projects/${projectId}?severity=low`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.some((i: { id: string }) => i.id === createdIncidentId)).toBe(
      true,
    );
  });

  it("GET /api/v1/safety-incidents/:id should retrieve single incident details", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/safety-incidents/${createdIncidentId}`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.id).toBe(createdIncidentId);
    expect(data.title).toBe("Tripping hazard identified near Scaffold B");
  });

  it("PATCH /api/v1/safety-incidents/:id should update status to investigating", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "PATCH",
      url: `/api/v1/safety-incidents/${createdIncidentId}`,
      payload: {
        status: "investigating",
        investigationNotes:
          "Safety officer conducted toolbox talk with electrical subcontractor",
        oshaRecordable: false,
      },
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.status).toBe("investigating");
    expect(data.investigationNotes).toBe(
      "Safety officer conducted toolbox talk with electrical subcontractor",
    );
  });

  it("POST /api/v1/safety-incidents/:id/resolve should resolve safety incident", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/safety-incidents/${createdIncidentId}/resolve`,
      payload: {
        rootCause: "Temporary power layout lacked standard cord hooks",
        correctiveAction:
          "Installed 10 overhead cable hooks along main corridor",
        preventiveAction:
          "Weekly safety walk to audit all temporary power lines",
      },
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data.status).toBe("resolved");
    expect(data.rootCause).toBe(
      "Temporary power layout lacked standard cord hooks",
    );
  });

  it("should enforce tenant isolation (cross-tenant access returns 404 or empty)", async () => {
    const getResponse = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/safety-incidents/${createdIncidentId}`,
    });
    expect(getResponse.statusCode).toBe(404);

    const listResponse = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/safety-incidents/projects/${otherProjectId}`,
    });
    expect(listResponse.statusCode).toBe(200);
    const { data } = listResponse.json();
    expect(data.some((i: { id: string }) => i.id === createdIncidentId)).toBe(
      false,
    );
  });

  it("DELETE /api/v1/safety-incidents/:id should soft-delete safety incident", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "DELETE",
      url: `/api/v1/safety-incidents/${createdIncidentId}`,
    });

    expect(response.statusCode).toBe(204);

    const getAfterDelete = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/safety-incidents/${createdIncidentId}`,
    });
    expect(getAfterDelete.statusCode).toBe(404);
  });
});
