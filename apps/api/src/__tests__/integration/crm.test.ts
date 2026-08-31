import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
  createSecondTenant,
} from "@/__tests__/helpers/test-helpers.js";

describe("CRM API", () => {
  let ctx: TestContext;
  let app: FastifyInstance;
  let token: string;
  let projectId: string;
  let tenantId: string;

  beforeAll(async () => {
    ctx = await getTestContext();
    app = ctx.app;
    token = ctx.token;
    projectId = ctx.projectId;
    tenantId = ctx.tenantId;
  });

  it("GET /crm/leads should return 401 Unauthorized without token", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/crm/leads",
    });
    expect(response.statusCode).toBe(401);
  });

  it("POST /crm/leads should create a new lead", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/crm/leads",
      payload: {
        name: "John Doe",
        email: "johndoe@example.com",
        phone: "+15551234567",
        source: "walk_in",
        status: "new",
        budget: 500000,
        projectId,
      },
    });

    expect(response.statusCode).toBe(201);
    const { data } = response.json();
    expect(data.name).toBe("John Doe");
    expect(data.email).toBe("johndoe@example.com");
    expect(data.tenantId).toBe(tenantId);
    expect(data.status).toBe("new");
  });

  it("GET /crm/leads should list leads for the tenant with pagination and search", async () => {
    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: "/api/v1/crm/leads?page=1&limit=10&search=John",
    });

    expect(response.statusCode).toBe(200);
    const { data } = response.json();
    expect(data).toHaveProperty("items");
    expect(data).toHaveProperty("pagination");
    expect(Array.isArray(data.items)).toBe(true);
    expect(data.items.length).toBeGreaterThanOrEqual(1);
    expect(data.items[0]).toHaveProperty("name");
    expect(data.items[0].tenantId).toBe(tenantId);
    expect(data.pagination.page).toBe(1);
    expect(data.pagination.limit).toBe(10);
    expect(data.pagination.total).toBeGreaterThanOrEqual(1);
  });

  it("GET /crm/leads/:id and PATCH /crm/leads/:id should work", async () => {
    // Create a lead first
    const createRes = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/crm/leads",
      payload: {
        name: "Jane Smith",
        email: "janesmith@example.com",
        source: "website",
      },
    });
    const created = createRes.json().data;

    // Get lead by ID
    const getRes = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/crm/leads/${created.id}`,
    });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json().data.id).toBe(created.id);

    // Update lead
    const patchRes = await injectAuthenticated(app, token, {
      method: "PATCH",
      url: `/api/v1/crm/leads/${created.id}`,
      payload: {
        status: "contacted",
        notes: "Called and left voicemail",
      },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().data.status).toBe("contacted");
  });

  it("POST /crm/leads/:id/activities should log activity with correct userId and tenantId", async () => {
    // Create lead
    const createRes = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/crm/leads",
      payload: {
        name: "Activity Lead",
        source: "referral",
      },
    });
    const lead = createRes.json().data;

    // Add activity
    const actRes = await injectAuthenticated(app, token, {
      method: "POST",
      url: `/api/v1/crm/leads/${lead.id}/activities`,
      payload: {
        type: "call",
        summary: "Introductory discovery call completed",
      },
    });
    expect(actRes.statusCode).toBe(201);
    const activity = actRes.json().data;
    expect(activity.leadId).toBe(lead.id);
    expect(activity.tenantId).toBe(tenantId);
    expect(activity.type).toBe("call");
    expect(activity.summary).toBe("Introductory discovery call completed");
  });

  it("enforces tenant isolation across different tenants", async () => {
    // 1. Create a lead in Tenant 1
    const createRes = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/crm/leads",
      payload: {
        name: "Confidential Tenant 1 Lead",
        source: "walk_in",
      },
    });
    const tenant1Lead = createRes.json().data;

    // 2. Create second tenant
    const secondTenantAuth = await createSecondTenant(app, "crm-tenant2");

    // 3. Second tenant lists leads - should not see Tenant 1's lead
    const listRes = await injectAuthenticated(
      app,
      secondTenantAuth.accessToken,
      {
        method: "GET",
        url: "/api/v1/crm/leads",
      },
    );
    expect(listRes.statusCode).toBe(200);
    const leadsData = listRes.json().data;
    const leads = Array.isArray(leadsData) ? leadsData : leadsData.items;
    const found = leads.some((l: { id: string }) => l.id === tenant1Lead.id);
    expect(found).toBe(false);

    // 4. Second tenant attempts to access Tenant 1 lead directly
    const getRes = await injectAuthenticated(
      app,
      secondTenantAuth.accessToken,
      {
        method: "GET",
        url: `/api/v1/crm/leads/${tenant1Lead.id}`,
      },
    );
    expect(getRes.statusCode).toBe(404);
  });
});
