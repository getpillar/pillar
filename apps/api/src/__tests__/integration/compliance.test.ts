import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
  createAuthenticatedUser,
  seedProject,
} from "@/__tests__/helpers/test-helpers.js";

describe("Compliance & Safety Talks API Integration Suite", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;
  let projectId: string;

  let otherToken: string;
  let otherProjectId: string;

  let subcontractorId: string;
  let createdCertId: string;
  let createdTalkId: string;

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
    token = ctx.token;
    projectId = ctx.projectId;

    const otherUser = await createAuthenticatedUser(app);
    otherToken = otherUser.accessToken;
    const otherProj = await seedProject(app, otherToken);
    otherProjectId = otherProj.id;

    // Seed a subcontractor for attaching certificates
    const subResp = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/subcontractors",
      payload: {
        name: "Apex Steel Erectors",
        trade: "Steel",
        contactName: "John Smith",
        contactEmail: `apex-${Date.now()}@example.com`,
        contactPhone: "+15559876543",
      },
    });
    subcontractorId = subResp.json().data.id;
  });

  it("POST /api/v1/insurance-certificates should log subcontractor certificate of insurance", async () => {
    const now = Date.now();
    const effectiveDate = new Date(
      now - 30 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const expirationDate = new Date(
      now + 365 * 24 * 60 * 60 * 1000,
    ).toISOString();

    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/insurance-certificates",
      payload: {
        subcontractorId,
        projectId,
        certificateType: "general_liability",
        policyNumber: "GL-998877",
        insurer: "Travelers Insurance",
        coverageAmount: 2000000,
        effectiveDate,
        expirationDate,
        holderName: "Pillar Construction LLC",
        additionalInsured: true,
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.id).toBeDefined();
    expect(data.subcontractorId).toBe(subcontractorId);
    expect(data.policyNumber).toBe("GL-998877");
    expect(data.certificateType).toBe("general_liability");
    expect(data.status).toBe("active");

    createdCertId = data.id;
  });

  it("GET /api/v1/insurance-certificates/subcontractors/:subcontractorId should list certificates", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/insurance-certificates/subcontractors/${subcontractorId}`,
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.some((c: { id: string }) => c.id === createdCertId)).toBe(true);
  });

  it("POST /api/v1/tool-box-talks should schedule safety toolbox talk with auto-sequence", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/tool-box-talks",
      payload: {
        projectId,
        title: "Fall Protection & Harness Inspection",
        topic: "fall_protection",
        content:
          "Detailed review of 100% tie-off policies, lanyard inspection, and anchor points.",
        durationMins: 15,
        scheduledDate: "2026-09-02",
        conductorName: "Safety Lead Sarah",
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.id).toBeDefined();
    expect(data.projectId).toBe(projectId);
    expect(data.title).toBe("Fall Protection & Harness Inspection");
    expect(data.talkNumber).toMatch(/^TBT-\d+$/);

    createdTalkId = data.id;
  });

  it("POST /api/v1/tool-box-talks/:id/attendees should record attendee attendance and acknowledgement", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/tool-box-talks/${createdTalkId}/attendees`,
      payload: {
        attendeeName: "Dave Miller",
        company: "Apex Steel Erectors",
        trade: "Ironworker",
        acknowledged: true,
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.id).toBeDefined();
    expect(data.attendeeName).toBe("Dave Miller");
  });

  it("GET /api/v1/compliance/overview should return platform compliance health", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: "/api/v1/compliance/overview",
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data).toHaveProperty("totalCertificates");
    expect(data).toHaveProperty("activeCount");
  });

  it("should enforce tenant isolation (cross-tenant access returns 404 or empty)", async () => {
    const getCertResp = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/insurance-certificates/${createdCertId}`,
    });
    expect(getCertResp.statusCode).toBe(404);

    const listTalksResp = await injectAuthenticated(app, otherToken, {
      method: "GET",
      url: `/api/v1/tool-box-talks/projects/${otherProjectId}`,
    });
    expect(listTalksResp.statusCode).toBe(200);
    const { data } = listTalksResp.json();
    expect(data.some((t: { id: string }) => t.id === createdTalkId)).toBe(
      false,
    );
  });

  it("DELETE /api/v1/insurance-certificates/:id should delete certificate", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "DELETE",
      url: `/api/v1/insurance-certificates/${createdCertId}`,
    });

    expect(response.statusCode).toBe(204);

    const getAfterDelete = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/insurance-certificates/${createdCertId}`,
    });
    expect(getAfterDelete.statusCode).toBe(404);
  });
});
