import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
} from "@/__tests__/helpers/test-helpers.js";

describe("Analytics & EVM API Integration Tests", () => {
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

  describe("GET /api/v1/analytics/summary", () => {
    it("should return 401 when unauthorized", async (t) => {
      if (!app) return t.skip();

      const response = await app.inject({
        method: "GET",
        url: "/api/v1/analytics/summary",
      });

      expect(response.statusCode).toBe(401);
    });

    it("should return executive analytics summary for authenticated manager", async (t) => {
      if (!app || !token) return t.skip();

      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: "/api/v1/analytics/summary",
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.success).toBe(true);
      expect(body.data).toHaveProperty("overview");
      expect(body.data).toHaveProperty("projectBreakdown");
    });
  });

  describe("GET /api/v1/analytics/subcontractor-performance", () => {
    it("should return subcontractor performance stats", async (t) => {
      if (!app || !token) return t.skip();

      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: "/api/v1/analytics/subcontractor-performance",
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.success).toBe(true);
      expect(Array.isArray(body.data)).toBe(true);
    });
  });

  describe("Project Analytics & Queue Verification", () => {
    it("GET /api/v1/analytics/projects/:projectId/forecast should return 404 for unknown project", async (t) => {
      if (!app || !token) return t.skip();

      const nonExistentId = randomUUID();
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/analytics/projects/${nonExistentId}/forecast`,
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe("NOT_FOUND");
    });

    it("POST /api/v1/analytics/projects/:projectId/forecast/generate should return 404 and NOT enqueue for unknown project", async (t) => {
      if (!app || !token) return t.skip();

      const nonExistentId = randomUUID();
      const response = await injectAuthenticated(app, token, {
        method: "POST",
        url: `/api/v1/analytics/projects/${nonExistentId}/forecast/generate`,
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe("NOT_FOUND");
    });

    it("POST /api/v1/analytics/projects/:projectId/forecast/generate should succeed for valid project", async (t) => {
      if (!app || !token || !projectId) return t.skip();

      const response = await injectAuthenticated(app, token, {
        method: "POST",
        url: `/api/v1/analytics/projects/${projectId}/forecast/generate`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().data.message).toContain("queued successfully");
    });

    it("GET /api/v1/analytics/projects/:projectId/risk-radar should return 404 for unknown project", async (t) => {
      if (!app || !token) return t.skip();

      const nonExistentId = randomUUID();
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/analytics/projects/${nonExistentId}/risk-radar`,
      });

      expect(response.statusCode).toBe(404);
    });

    it("POST /api/v1/analytics/projects/:projectId/risk-radar/generate should return 404 for unknown project", async (t) => {
      if (!app || !token) return t.skip();

      const nonExistentId = randomUUID();
      const response = await injectAuthenticated(app, token, {
        method: "POST",
        url: `/api/v1/analytics/projects/${nonExistentId}/risk-radar/generate`,
      });

      expect(response.statusCode).toBe(404);
    });

    it("GET /api/v1/analytics/projects/:projectId/task-velocity should return 404 for unknown project", async (t) => {
      if (!app || !token) return t.skip();

      const nonExistentId = randomUUID();
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/analytics/projects/${nonExistentId}/task-velocity`,
      });

      expect(response.statusCode).toBe(404);
    });

    it("GET /api/v1/analytics/projects/:projectId/task-velocity should return 200 for valid project", async (t) => {
      if (!app || !token || !projectId) return t.skip();

      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/analytics/projects/${projectId}/task-velocity`,
      });

      expect(response.statusCode).toBe(200);
      expect(Array.isArray(response.json().data)).toBe(true);
    });
  });

  describe("GET /api/v1/analytics/export/:type", () => {
    it("should return 400 for invalid export type", async (t) => {
      if (!app || !token) return t.skip();

      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: "/api/v1/analytics/export/invalid-type",
      });

      expect(response.statusCode).toBe(400);
    });

    it("should export portfolio CSV with security headers", async (t) => {
      if (!app || !token) return t.skip();

      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: "/api/v1/analytics/export/portfolio",
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toContain("text/csv");
      expect(response.headers["x-content-type-options"]).toBe("nosniff");
      expect(response.headers["content-disposition"]).toContain(
        "analytics-portfolio-",
      );
    });
  });

  describe("EVM Endpoints", () => {
    it("GET /api/v1/analytics/evm/projects/:projectId should return 404 for unknown project", async (t) => {
      if (!app || !token) return t.skip();

      const nonExistentId = randomUUID();
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/analytics/evm/projects/${nonExistentId}`,
      });

      expect(response.statusCode).toBe(404);
    });

    it("GET /api/v1/analytics/evm/projects/:projectId should return metrics for valid project", async (t) => {
      if (!app || !token || !projectId) return t.skip();

      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/analytics/evm/projects/${projectId}`,
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.success).toBe(true);
      expect(body.data.metrics).toMatchObject({
        projectId,
      });
    });

    it("GET /api/v1/analytics/evm/portfolio should return aggregate portfolio EVM", async (t) => {
      if (!app || !token) return t.skip();

      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: "/api/v1/analytics/evm/portfolio",
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.success).toBe(true);
      expect(body.data.summary).toHaveProperty("totalBudgetAtCompletion");
      expect(body.data.summary).toHaveProperty("overallCPI");
      expect(Array.isArray(body.data.summary.projects)).toBe(true);
    });
  });
});
