/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { cashFlowRoutes } from "@/modules/finance/routes/cashflow.routes.js";
import * as CashflowService from "@/modules/finance/services/cashflow.service.js";

// Mock cashflow service
vi.mock("@/modules/finance/services/cashflow.service.js", () => ({
  getLatestCashFlowForecast: vi.fn(),
  generateCashFlowForecast: vi.fn(),
}));

describe("Cash Flow Routes — Tenant Guard, Auth, Param Validation & Queueing", () => {
  let app: any;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;
  let mockQueueAdd: any;

  const mockTenantId = "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d";
  const mockUserId = "f1e2d3c4-b5a6-9876-5432-1a2b3c4d5e6f";
  const mockProjectId = "11111111-2222-3333-4444-555555555555";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentTenantId = undefined;
    currentUserId = undefined;
    currentRole = undefined;

    mockQueueAdd = vi.fn().mockResolvedValue({ id: "job-123" });

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);
    app.decorate("requireIdempotency", async () => {});
    app.decorate("queues", {
      analytics: {
        add: mockQueueAdd,
      },
    });
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = currentTenantId;
      req.userId = currentUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(cashFlowRoutes);
    await app.ready();
  });

  // 1. GET /projects/:projectId/cash-flow
  describe("GET /projects/:projectId/cash-flow", () => {
    it("rejects request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/cash-flow`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
      expect(CashflowService.getLatestCashFlowForecast).not.toHaveBeenCalled();
    });

    it("rejects invalid projectId (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: "/projects/not-a-valid-uuid/cash-flow",
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("VALIDATION_ERROR");
      expect(CashflowService.getLatestCashFlowForecast).not.toHaveBeenCalled();
    });

    it("returns latest cash flow forecast (200 OK)", async () => {
      currentTenantId = mockTenantId;
      const mockForecast = {
        id: "forecast-123",
        projectId: mockProjectId,
        tenantId: mockTenantId,
        forecastDate: "2026-03-10T00:00:00.000Z",
        dailyProjections: [],
        cashGapAlerts: [],
        recommendations: [],
      };
      vi.mocked(
        CashflowService.getLatestCashFlowForecast,
      ).mockResolvedValueOnce(mockForecast as any);

      const res = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/cash-flow`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockForecast);
      expect(CashflowService.getLatestCashFlowForecast).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
      );
    });

    it("returns null data if no forecast exists yet (200 OK)", async () => {
      currentTenantId = mockTenantId;
      vi.mocked(
        CashflowService.getLatestCashFlowForecast,
      ).mockResolvedValueOnce(null);

      const res = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/cash-flow`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toBeNull();
    });
  });

  // 2. POST /projects/:projectId/cash-flow/generate
  describe("POST /projects/:projectId/cash-flow/generate", () => {
    it("rejects request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/cash-flow/generate`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
      expect(mockQueueAdd).not.toHaveBeenCalled();
    });

    it("rejects unauthenticated user (401 UNAUTHORIZED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = undefined;

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/cash-flow/generate`,
      });

      expect(res.statusCode).toBe(401);
      expect(mockQueueAdd).not.toHaveBeenCalled();
    });

    it("rejects Viewer role (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/cash-flow/generate`,
      });

      expect(res.statusCode).toBe(403);
      expect(mockQueueAdd).not.toHaveBeenCalled();
    });

    it("rejects Member role (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/cash-flow/generate`,
      });

      expect(res.statusCode).toBe(403);
      expect(mockQueueAdd).not.toHaveBeenCalled();
    });

    it("rejects invalid projectId (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const res = await app.inject({
        method: "POST",
        url: "/projects/invalid-uuid/cash-flow/generate",
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("VALIDATION_ERROR");
      expect(mockQueueAdd).not.toHaveBeenCalled();
    });

    it("queues generation job for authorized Manager (200 OK)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/cash-flow/generate`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.message).toContain("queued successfully");
      expect(mockQueueAdd).toHaveBeenCalledWith("generate-cashflow-forecast", {
        projectId: mockProjectId,
        tenantId: mockTenantId,
      });
    });

    it("queues generation job for authorized Admin/Owner (200 OK)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/cash-flow/generate`,
      });

      expect(res.statusCode).toBe(200);
      expect(mockQueueAdd).toHaveBeenCalledWith("generate-cashflow-forecast", {
        projectId: mockProjectId,
        tenantId: mockTenantId,
      });
    });
  });
});
