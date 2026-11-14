/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { ownerReportRoutes } from "@/modules/reports/routes/owner-report.routes.js";
import * as OwnerReportService from "@/modules/reports/services/owner-report.service.js";

vi.mock("@/modules/reports/services/owner-report.service.js", () => ({
  createOwnerReport: vi.fn(),
  getOwnerReports: vi.fn(),
  getOwnerReportById: vi.fn(),
  deleteOwnerReport: vi.fn(),
}));

describe("Owner Report Routes Unit Test Suite", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";
  const mockReportId = "44444444-4444-4444-4444-444444444444";

  let app: any;
  let currentRole: Role | undefined;
  let hasTenant: boolean;

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;
    hasTenant = true;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = hasTenant ? mockTenantId : undefined;
      req.userId = mockUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(ownerReportRoutes);
    await app.ready();
  });

  describe("POST /projects/:projectId/owner-reports", () => {
    const payload = {
      startDate: "2026-08-01T00:00:00.000Z",
      endDate: "2026-08-07T00:00:00.000Z",
    };

    it("returns 202 Accepted with pending report info", async () => {
      const result = { id: mockReportId, status: "DRAFT_PENDING" };
      vi.mocked(OwnerReportService.createOwnerReport).mockResolvedValueOnce({
        data: result,
      } as any);

      const response = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/owner-reports`,
        payload,
      });

      expect(response.statusCode).toBe(202);
      expect(response.json()).toEqual({ success: true, data: result });
      expect(OwnerReportService.createOwnerReport).toHaveBeenCalledWith(
        mockTenantId,
        mockProjectId,
        payload,
      );
    });

    it("returns 404 when project not found", async () => {
      vi.mocked(OwnerReportService.createOwnerReport).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/owner-reports`,
        payload,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("GET /projects/:projectId/owner-reports", () => {
    it("returns 200 with list of reports", async () => {
      const mockReports = [
        {
          id: mockReportId,
          status: "COMPLETED",
          startDate: "2026-08-01",
          endDate: "2026-08-07",
        },
      ];
      vi.mocked(OwnerReportService.getOwnerReports).mockResolvedValueOnce({
        data: mockReports,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/owner-reports`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockReports });
    });

    it("returns 200 with query filters", async () => {
      const mockReports = [{ id: mockReportId, status: "GENERATING" }];
      vi.mocked(OwnerReportService.getOwnerReports).mockResolvedValueOnce({
        data: mockReports,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/owner-reports?status=GENERATING&page=1&limit=10`,
      });

      expect(response.statusCode).toBe(200);
      expect(OwnerReportService.getOwnerReports).toHaveBeenCalledWith(
        mockTenantId,
        mockProjectId,
        expect.objectContaining({ status: "GENERATING", page: 1, limit: 10 }),
      );
    });

    it("returns 404 when project not found", async () => {
      vi.mocked(OwnerReportService.getOwnerReports).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/owner-reports`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("GET /projects/:projectId/owner-reports/:reportId", () => {
    it("returns 200 with report details", async () => {
      const mockReport = {
        id: mockReportId,
        status: "COMPLETED",
        documentUrl: "https://s3.local/owner.pdf",
      };
      vi.mocked(OwnerReportService.getOwnerReportById).mockResolvedValueOnce({
        data: mockReport,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/owner-reports/${mockReportId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockReport });
    });

    it("returns 404 when report not found", async () => {
      vi.mocked(OwnerReportService.getOwnerReportById).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/owner-reports/${mockReportId}`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("DELETE /projects/:projectId/owner-reports/:reportId", () => {
    it("returns 204 on successful delete", async () => {
      vi.mocked(OwnerReportService.deleteOwnerReport).mockResolvedValueOnce({
        data: true,
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/projects/${mockProjectId}/owner-reports/${mockReportId}`,
      });

      expect(response.statusCode).toBe(204);
    });

    it("returns 404 when report not found", async () => {
      vi.mocked(OwnerReportService.deleteOwnerReport).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/projects/${mockProjectId}/owner-reports/${mockReportId}`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("Security & Validation", () => {
    it("rejects unauthorized role (Viewer) on generate with 403 Forbidden", async () => {
      currentRole = Role.Viewer;

      const response = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/owner-reports`,
        payload: {
          startDate: "2026-08-01T00:00:00.000Z",
          endDate: "2026-08-07T00:00:00.000Z",
        },
      });

      expect(response.statusCode).toBe(403);
    });

    it("rejects non-admin role (Manager) on delete with 403 Forbidden", async () => {
      currentRole = Role.Manager;

      const response = await app.inject({
        method: "DELETE",
        url: `/projects/${mockProjectId}/owner-reports/${mockReportId}`,
      });

      expect(response.statusCode).toBe(403);
    });

    it("rejects request without tenant with 400 Bad Request", async () => {
      hasTenant = false;

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/owner-reports`,
      });

      expect(response.statusCode).toBe(400);
    });

    it("rejects invalid UUID parameter with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/owner-reports/bad-uuid`,
      });

      expect(response.statusCode).toBe(400);
    });
  });
});
