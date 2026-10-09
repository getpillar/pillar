import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
} from "@/__tests__/helpers/test-helpers.js";

describe("Audit Logs API Integration Tests", () => {
  let ctx: TestContext | undefined;
  let app: FastifyInstance | undefined;
  let token: string | undefined;
  let projectId: string | undefined;

  beforeAll(async () => {
    try {
      ctx = await getTestContext();
      app = ctx.app;
      token = ctx.token;
      projectId = ctx.projectId;
    } catch {
      // Database not reachable; skip DB integration tests in offline/mock mode
    }
  });

  it("GET /api/v1/audit-logs should return 401 when unauthorized", async (t) => {
    if (!app) return t.skip();

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs",
    });

    expect(response.statusCode).toBe(401);
  });

  it("GET /api/v1/audit-logs should return paginated audit logs for authenticated admin", async (t) => {
    if (!app || !token) return t.skip();

    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: "/api/v1/audit-logs?page=1&limit=10",
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data.items)).toBe(true);
    expect(body.data.pagination).toMatchObject({
      page: 1,
      limit: 10,
    });
  });

  it("GET /api/v1/audit-logs/records/:model/:recordId should return record change history", async (t) => {
    if (!app || !token || !projectId) return t.skip();

    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: `/api/v1/audit-logs/records/Project/${projectId}`,
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
  });

  it("GET /api/v1/audit-logs/export should stream sanitized CSV report", async (t) => {
    if (!app || !token) return t.skip();

    const response = await injectAuthenticated(app, token, {
      method: "GET",
      url: "/api/v1/audit-logs/export?page=1&limit=50",
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/csv");
    expect(response.headers["content-disposition"]).toContain("attachment;");
    expect(response.body).toContain(
      "Log ID,Timestamp,Action,Model,Record ID,User Name,User Email",
    );
  });

  it("POST /api/v1/audit-logs/archive should validate payload and support dryRun", async (t) => {
    if (!app || !token) return t.skip();

    const dryRunResponse = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/audit-logs/archive",
      payload: {
        retentionDays: 90,
        dryRun: true,
        batchSize: 100,
      },
    });

    expect(dryRunResponse.statusCode).toBe(200);
    const body = dryRunResponse.json();
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({
      dryRun: true,
    });

    // Test validation: retentionDays below minimum (30)
    const invalidResponse = await injectAuthenticated(app, token, {
      method: "POST",
      url: "/api/v1/audit-logs/archive",
      payload: {
        retentionDays: 10,
      },
    });

    expect(invalidResponse.statusCode).toBe(400);
  });
});
