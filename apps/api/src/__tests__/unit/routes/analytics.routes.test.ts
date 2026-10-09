/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { analyticsRoutes } from "@/modules/analytics/routes/analytics.routes.js";
import { evmRoutes } from "@/modules/analytics/routes/evm.routes.js";
import * as AnalyticsService from "@/modules/analytics/services/analytics.service.js";
import { getLatestProjectForecast } from "@/modules/analytics/services/forecaster.service.js";
import { getLatestRiskRadar } from "@/modules/analytics/services/risk-radar.service.js";
import * as EvmService from "@/modules/analytics/services/evm.service.js";
import { prisma } from "@pillar/database";
import { NotFoundError } from "@/common/errors.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock("@/modules/analytics/services/analytics.service.js", () => ({
  getAnalyticsSummary: vi.fn(),
  getSubcontractorPerformance: vi.fn(),
  getProjectTaskVelocity: vi.fn(),
  exportAnalytics: vi.fn(),
}));

vi.mock("@/modules/analytics/services/forecaster.service.js", () => ({
  getLatestProjectForecast: vi.fn(),
}));

vi.mock("@/modules/analytics/services/risk-radar.service.js", () => ({
  getLatestRiskRadar: vi.fn(),
}));

vi.mock("@/modules/analytics/services/evm.service.js", () => ({
  getProjectEVMMetrics: vi.fn(),
  getPortfolioEVMMetrics: vi.fn(),
}));

describe("Analytics & EVM Routes Unit Tests", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const validProjectId = "33333333-3333-3333-3333-333333333333";

  let app: any;
  let currentRole: Role | undefined;
  const mockQueueAdd = vi.fn();

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.decorate("queues", {
      analytics: {
        add: mockQueueAdd,
      },
    });

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = mockTenantId;
      req.userId = mockUserId;
      req.userRole = currentRole;
    });

    await app.register(analyticsRoutes, { prefix: "/analytics" });
    await app.register(evmRoutes, { prefix: "/analytics" });
    await app.ready();
  });

  describe("GET /analytics/summary", () => {
    it("should return executive summary for authenticated Admin/Manager", async () => {
      (AnalyticsService.getAnalyticsSummary as any).mockResolvedValueOnce({
        data: { activeProjectsCount: 5, totalBudget: 1000000 },
      });

      const res = await app.inject({
        method: "GET",
        url: "/analytics/summary",
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.success).toBe(true);
      expect(json.data.activeProjectsCount).toBe(5);
      expect(AnalyticsService.getAnalyticsSummary).toHaveBeenCalledWith(
        mockTenantId,
      );
    });

    it("should enforce RBAC and reject unauthorized role with 403", async () => {
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "GET",
        url: "/analytics/summary",
      });

      expect(res.statusCode).toBe(403);
      expect(AnalyticsService.getAnalyticsSummary).not.toHaveBeenCalled();
    });
  });

  describe("GET /analytics/subcontractor-performance", () => {
    it("should return subcontractor performance for Manager", async () => {
      currentRole = Role.Manager;
      (
        AnalyticsService.getSubcontractorPerformance as any
      ).mockResolvedValueOnce({
        data: [{ subcontractorId: "sub-1", score: 95 }],
      });

      const res = await app.inject({
        method: "GET",
        url: "/analytics/subcontractor-performance",
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.success).toBe(true);
      expect(json.data).toHaveLength(1);
    });

    it("should return 403 for Member", async () => {
      currentRole = Role.Member;

      const res = await app.inject({
        method: "GET",
        url: "/analytics/subcontractor-performance",
      });

      expect(res.statusCode).toBe(403);
    });
  });

  describe("Forecast Endpoints", () => {
    it("GET /analytics/projects/:projectId/forecast should return 404 for unknown project", async () => {
      (prisma.project.findFirst as any).mockResolvedValueOnce(null);

      const res = await app.inject({
        method: "GET",
        url: `/analytics/projects/${validProjectId}/forecast`,
      });

      expect(res.statusCode).toBe(404);
      expect(getLatestProjectForecast).not.toHaveBeenCalled();
    });

    it("GET /analytics/projects/:projectId/forecast should return forecast for existing project", async () => {
      (prisma.project.findFirst as any).mockResolvedValueOnce({
        id: validProjectId,
      });
      (getLatestProjectForecast as any).mockResolvedValueOnce({
        estimatedCompletionDate: "2027-01-01",
      });

      const res = await app.inject({
        method: "GET",
        url: `/analytics/projects/${validProjectId}/forecast`,
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.success).toBe(true);
      expect(json.data.estimatedCompletionDate).toBe("2027-01-01");
    });

    it("POST /analytics/projects/:projectId/forecast/generate should return 404 and NOT enqueue for unknown project", async () => {
      (prisma.project.findFirst as any).mockResolvedValueOnce(null);

      const res = await app.inject({
        method: "POST",
        url: `/analytics/projects/${validProjectId}/forecast/generate`,
      });

      expect(res.statusCode).toBe(404);
      expect(mockQueueAdd).not.toHaveBeenCalled();
    });

    it("POST /analytics/projects/:projectId/forecast/generate should enqueue job for existing project", async () => {
      (prisma.project.findFirst as any).mockResolvedValueOnce({
        id: validProjectId,
      });

      const res = await app.inject({
        method: "POST",
        url: `/analytics/projects/${validProjectId}/forecast/generate`,
      });

      expect(res.statusCode).toBe(200);
      expect(mockQueueAdd).toHaveBeenCalledWith("generate-project-forecast", {
        projectId: validProjectId,
        tenantId: mockTenantId,
      });
    });
  });

  describe("Risk Radar Endpoints", () => {
    it("GET /analytics/projects/:projectId/risk-radar should return 404 for unknown project", async () => {
      (prisma.project.findFirst as any).mockResolvedValueOnce(null);

      const res = await app.inject({
        method: "GET",
        url: `/analytics/projects/${validProjectId}/risk-radar`,
      });

      expect(res.statusCode).toBe(404);
    });

    it("GET /analytics/projects/:projectId/risk-radar should return risk radar for valid project", async () => {
      (prisma.project.findFirst as any).mockResolvedValueOnce({
        id: validProjectId,
      });
      (getLatestRiskRadar as any).mockResolvedValueOnce({
        overallRiskScore: 42,
        factors: [],
      });

      const res = await app.inject({
        method: "GET",
        url: `/analytics/projects/${validProjectId}/risk-radar`,
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.success).toBe(true);
      expect(json.data.overallRiskScore).toBe(42);
    });

    it("POST /analytics/projects/:projectId/risk-radar/generate should return 404 for unknown project", async () => {
      (prisma.project.findFirst as any).mockResolvedValueOnce(null);

      const res = await app.inject({
        method: "POST",
        url: `/analytics/projects/${validProjectId}/risk-radar/generate`,
      });

      expect(res.statusCode).toBe(404);
      expect(mockQueueAdd).not.toHaveBeenCalled();
    });

    it("POST /analytics/projects/:projectId/risk-radar/generate should enqueue job for valid project", async () => {
      (prisma.project.findFirst as any).mockResolvedValueOnce({
        id: validProjectId,
      });

      const res = await app.inject({
        method: "POST",
        url: `/analytics/projects/${validProjectId}/risk-radar/generate`,
      });

      expect(res.statusCode).toBe(200);
      expect(mockQueueAdd).toHaveBeenCalledWith("generate-risk-radar", {
        projectId: validProjectId,
        tenantId: mockTenantId,
      });
    });
  });

  describe("Task Velocity & CSV Export", () => {
    it("GET /analytics/projects/:projectId/task-velocity should return 404 for non-existent project", async () => {
      (prisma.project.findFirst as any).mockResolvedValueOnce(null);

      const res = await app.inject({
        method: "GET",
        url: `/analytics/projects/${validProjectId}/task-velocity`,
      });

      expect(res.statusCode).toBe(404);
    });

    it("GET /analytics/export/:type should reject invalid export type with 400", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/analytics/export/invalid_type",
      });

      expect(res.statusCode).toBe(400);
      expect(AnalyticsService.exportAnalytics).not.toHaveBeenCalled();
    });

    it("GET /analytics/export/portfolio should return CSV stream with security headers", async () => {
      const csvData = '"Project","Budget"\n"Alpha","100000"';
      (AnalyticsService.exportAnalytics as any).mockResolvedValueOnce(csvData);

      const res = await app.inject({
        method: "GET",
        url: "/analytics/export/portfolio",
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toContain("text/csv");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["content-disposition"]).toContain("attachment;");
      expect(res.body).toBe(csvData);
    });
  });

  describe("EVM Endpoints", () => {
    it("GET /analytics/evm/projects/:projectId should return 404 if project is not found", async () => {
      (EvmService.getProjectEVMMetrics as any).mockRejectedValueOnce(
        new NotFoundError("Project"),
      );

      const res = await app.inject({
        method: "GET",
        url: `/analytics/evm/projects/${validProjectId}`,
      });

      expect(res.statusCode).toBe(404);
      const json = res.json();
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("NOT_FOUND");
    });

    it("GET /analytics/evm/projects/:projectId should return metrics if project exists", async () => {
      (EvmService.getProjectEVMMetrics as any).mockResolvedValueOnce({
        data: { cpi: 1.05, spi: 0.98, cv: 5000, sv: -2000 },
      });

      const res = await app.inject({
        method: "GET",
        url: `/analytics/evm/projects/${validProjectId}`,
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.success).toBe(true);
      expect(json.data.cpi).toBe(1.05);
    });

    it("GET /analytics/evm/portfolio should return portfolio metrics for Manager", async () => {
      currentRole = Role.Manager;
      (EvmService.getPortfolioEVMMetrics as any).mockResolvedValueOnce({
        data: { portfolioCpi: 1.02, totalBudget: 5000000 },
      });

      const res = await app.inject({
        method: "GET",
        url: "/analytics/evm/portfolio",
      });

      expect(res.statusCode).toBe(200);
      const json = res.json();
      expect(json.success).toBe(true);
      expect(json.data.portfolioCpi).toBe(1.02);
    });

    it("GET /analytics/evm/portfolio should reject Member with 403", async () => {
      currentRole = Role.Member;

      const res = await app.inject({
        method: "GET",
        url: "/analytics/evm/portfolio",
      });

      expect(res.statusCode).toBe(403);
    });
  });
});
