/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { budgetAnomalyRoutes } from "@/modules/budget/routes/budget-anomaly.routes.js";
import * as AnomalyService from "@/modules/budget/services/budget-anomaly.service.js";

vi.mock("@/modules/budget/services/budget-anomaly.service.js", () => ({
  analyzeBudgetAnomalies: vi.fn(),
  detectAndAlertBudgetAnomalies: vi.fn(),
}));

describe("Budget Anomaly Routes - Consistent Error Handling & RBAC", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";

  let app: any;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;

  beforeEach(async () => {
    vi.clearAllMocks();
    currentUserId = mockUserId;
    currentRole = Role.Admin;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = mockTenantId;
      req.userId = currentUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(budgetAnomalyRoutes);
    await app.ready();
  });

  describe("GET /projects/:projectId/anomalies", () => {
    it("rejects with 401 UNAUTHORIZED when userId is missing", async () => {
      currentUserId = undefined;

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/anomalies`,
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error?.code).toBe("UNAUTHORIZED");
      expect(AnomalyService.analyzeBudgetAnomalies).not.toHaveBeenCalled();
    });

    it("returns 200 with anomaly analysis data", async () => {
      const mockData = {
        summary: { totalEstimatedCost: 10000, totalActualCost: 5000 },
        anomalies: [],
      };
      vi.mocked(AnomalyService.analyzeBudgetAnomalies).mockResolvedValueOnce({
        data: mockData,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/anomalies`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().data).toEqual(mockData);
      expect(AnomalyService.analyzeBudgetAnomalies).toHaveBeenCalledWith(
        mockTenantId,
        mockProjectId,
      );
    });

    it("returns 400 when projectId is not a valid UUID", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/projects/not-a-uuid/anomalies",
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error?.code).toBe("VALIDATION_ERROR");
      expect(AnomalyService.analyzeBudgetAnomalies).not.toHaveBeenCalled();
    });

    it("propagates unhandled service error to global errorHandler (500)", async () => {
      vi.mocked(AnomalyService.analyzeBudgetAnomalies).mockRejectedValueOnce(
        new Error("Database connection lost"),
      );

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/anomalies`,
      });

      expect(response.statusCode).toBe(500);
      expect(response.json().error?.code).toBe("INTERNAL_SERVER_ERROR");
    });
  });

  describe("POST /projects/:projectId/anomalies/detect", () => {
    it("rejects with 401 UNAUTHORIZED when userId is missing", async () => {
      currentUserId = undefined;

      const response = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/anomalies/detect`,
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error?.code).toBe("UNAUTHORIZED");
      expect(
        AnomalyService.detectAndAlertBudgetAnomalies,
      ).not.toHaveBeenCalled();
    });

    it("rejects with 403 FORBIDDEN when user has insufficient role (e.g. Viewer)", async () => {
      currentRole = Role.Viewer;

      const response = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/anomalies/detect`,
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error?.code).toBe("FORBIDDEN");
      expect(
        AnomalyService.detectAndAlertBudgetAnomalies,
      ).not.toHaveBeenCalled();
    });

    it("returns 200 with detection results when authorized (Manager, Admin, Owner)", async () => {
      currentRole = Role.Manager;
      const mockResult = { alertedCount: 2, anomaliesFound: 2 };
      vi.mocked(
        AnomalyService.detectAndAlertBudgetAnomalies,
      ).mockResolvedValueOnce({
        data: mockResult,
      } as any);

      const response = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/anomalies/detect`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().data).toEqual(mockResult);
      expect(AnomalyService.detectAndAlertBudgetAnomalies).toHaveBeenCalledWith(
        mockTenantId,
        mockProjectId,
      );
    });

    it("returns 400 when projectId is not a valid UUID", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/projects/invalid-uuid/anomalies/detect",
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error?.code).toBe("VALIDATION_ERROR");
      expect(
        AnomalyService.detectAndAlertBudgetAnomalies,
      ).not.toHaveBeenCalled();
    });

    it("propagates unhandled service error to global errorHandler (500) consistently", async () => {
      vi.mocked(
        AnomalyService.detectAndAlertBudgetAnomalies,
      ).mockRejectedValueOnce(new Error("Notification provider outage"));

      const response = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/anomalies/detect`,
      });

      expect(response.statusCode).toBe(500);
      expect(response.json().error?.code).toBe("INTERNAL_SERVER_ERROR");
    });
  });
});
