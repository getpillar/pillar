import { describe, it, expect, beforeAll } from "vitest";
import { FastifyInstance } from "fastify";
import {
  getTestContext,
  TestContext,
  injectAuthenticated,
} from "@/__tests__/helpers/test-helpers.js";

describe("Reports API Integration Suite", () => {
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

  describe("Daily Reports (/daily-reports)", () => {
    let reportId: string;

    it("POST /api/v1/daily-reports should create a daily report", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "POST",
        url: "/api/v1/daily-reports",
        payload: {
          projectId,
          reportDate: new Date().toISOString(),
          weather: "Clear",
          temperature: 72,
          humidity: 45,
          workSummary: "Framing inspection passed.",
          workersCount: 14,
        },
      });

      expect(response.statusCode).toBe(201);
      const { data } = response.json();
      expect(data.workSummary).toBe("Framing inspection passed.");
      reportId = data.id;
    });

    it("GET /api/v1/daily-reports/projects/:projectId should list reports", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/daily-reports/projects/${projectId}`,
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(data).toHaveProperty("items");
      expect(Array.isArray(data.items)).toBe(true);
      expect(data.items.length).toBeGreaterThan(0);
    });

    it("GET /api/v1/daily-reports/:id/pdf should generate PDF document", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/daily-reports/${reportId}/pdf`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("application/pdf");
    });
  });

  describe("Progress Reports (/reports)", () => {
    it("GET /api/v1/reports/projects/:projectId/weekly should compute weekly progress metrics", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/reports/projects/${projectId}/weekly`,
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(data).toHaveProperty("tasks");
      expect(data).toHaveProperty("expenses");
      expect(data).toHaveProperty("changeOrders");
      expect(data).toHaveProperty("safety");
    });

    it("GET /api/v1/reports/projects/:projectId/monthly should compute monthly progress metrics", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/reports/projects/${projectId}/monthly`,
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(data).toHaveProperty("tasks");
      expect(data).toHaveProperty("period");
    });

    it("GET /api/v1/reports/projects/:projectId/weekly/pdf should return weekly PDF", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/reports/projects/${projectId}/weekly/pdf`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("application/pdf");
    });
  });

  describe("Owner Reports (/reports)", () => {
    it("POST /api/v1/reports/projects/:projectId/owner-reports should create a draft owner report", async () => {
      const now = new Date();
      const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

      const response = await injectAuthenticated(app, token, {
        method: "POST",
        url: `/api/v1/reports/projects/${projectId}/owner-reports`,
        payload: {
          startDate: start.toISOString(),
          endDate: now.toISOString(),
        },
      });

      expect(response.statusCode).toBe(202);
      const { data } = response.json();
      expect(data).toHaveProperty("id");
      expect(data.status).toBe("DRAFT_PENDING");
    });

    it("GET /api/v1/reports/projects/:projectId/owner-reports should list owner reports", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/reports/projects/${projectId}/owner-reports`,
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(Array.isArray(data)).toBe(true);
      expect(data.length).toBeGreaterThan(0);
    });
  });

  describe("Weather Delays (/weather-delays)", () => {
    let delayId: string;

    it("POST /api/v1/weather-delays should log a weather delay", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "POST",
        url: "/api/v1/weather-delays",
        payload: {
          projectId,
          delayDate: new Date().toISOString(),
          weatherType: "rain",
          hoursLost: 4.5,
          fullDayLost: false,
          description: "Heavy rain halt on slab concrete curing.",
          reportedToOwner: true,
        },
      });

      expect(response.statusCode).toBe(201);
      const { data } = response.json();
      expect(data.weatherType).toBe("rain");
      expect(Number(data.hoursLost)).toBe(4.5);
      delayId = data.id;
    });

    it("GET /api/v1/weather-delays/projects/:projectId/summary should return delay totals", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/weather-delays/projects/${projectId}/summary`,
      });

      expect(response.statusCode).toBe(200);
      const { data } = response.json();
      expect(data.totalDelays).toBeGreaterThanOrEqual(1);
      expect(data.totalHoursLost).toBeGreaterThanOrEqual(4.5);
      expect(data.byType).toHaveProperty("rain");
    });

    it("GET /api/v1/weather-delays/projects/:projectId/summary/pdf should export PDF summary", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "GET",
        url: `/api/v1/weather-delays/projects/${projectId}/summary/pdf`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("application/pdf");
    });

    it("DELETE /api/v1/weather-delays/:id should remove weather delay", async () => {
      const response = await injectAuthenticated(app, token, {
        method: "DELETE",
        url: `/api/v1/weather-delays/${delayId}`,
      });

      expect(response.statusCode).toBe(204);
    });
  });
});
