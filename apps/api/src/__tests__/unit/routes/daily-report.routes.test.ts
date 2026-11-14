/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { dailyReportRoutes } from "@/modules/reports/routes/daily-report.routes.js";
import * as DailyReportService from "@/modules/reports/services/daily-report.service.js";

vi.mock("@/common/integrations/pdf-generator.js", () => ({
  generatePdfBuffer: vi
    .fn()
    .mockResolvedValue(Buffer.from("%PDF-1.4 mock pdf")),
}));

vi.mock("@/modules/reports/services/daily-report.service.js", () => ({
  getDailyReports: vi.fn(),
  getDailyReportById: vi.fn(),
  createDailyReport: vi.fn(),
  updateDailyReport: vi.fn(),
  signOffDailyReport: vi.fn(),
  deleteDailyReport: vi.fn(),
  getDailyReportCalendar: vi.fn(),
  getProjectFieldIntelligenceRollup: vi.fn(),
  generateExecutiveSummary: vi.fn(),
}));

describe("Daily Report Routes Unit Test Suite", () => {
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

    await app.register(dailyReportRoutes);
    await app.ready();
  });

  describe("GET /projects/:projectId", () => {
    it("returns 200 with paginated daily reports", async () => {
      const mockResult = {
        items: [{ id: mockReportId, reportDate: "2026-08-01" }],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      };
      vi.mocked(DailyReportService.getDailyReports).mockResolvedValueOnce({
        data: mockResult,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockResult });
    });

    it("returns 200 with query filters", async () => {
      const mockResult = {
        items: [],
        meta: { page: 2, limit: 10, total: 0, totalPages: 0 },
      };
      vi.mocked(DailyReportService.getDailyReports).mockResolvedValueOnce({
        data: mockResult,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}?page=2&limit=10&startDate=2026-08-01T00:00:00.000Z`,
      });

      expect(response.statusCode).toBe(200);
      expect(DailyReportService.getDailyReports).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: mockProjectId,
          tenantId: mockTenantId,
          page: 2,
          limit: 10,
        }),
      );
    });

    it("returns 404 when project not found", async () => {
      vi.mocked(DailyReportService.getDailyReports).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("GET /:id", () => {
    it("returns 200 with single daily report", async () => {
      const mockReport = {
        id: mockReportId,
        reportDate: "2026-08-01",
        workSummary: "Framing work completed",
      };
      vi.mocked(DailyReportService.getDailyReportById).mockResolvedValueOnce({
        data: mockReport,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/${mockReportId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockReport });
    });

    it("returns 404 when report not found", async () => {
      vi.mocked(DailyReportService.getDailyReportById).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/${mockReportId}`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("GET /:id/pdf", () => {
    it("generates and downloads PDF with 200", async () => {
      const mockReport = {
        id: mockReportId,
        reportDate: new Date("2026-08-01"),
        workSummary: "All tasks completed",
        author: { name: "John Doe" },
        project: { name: "Skyline Tower" },
        supervisorSignOff: true,
      };
      vi.mocked(DailyReportService.getDailyReportById).mockResolvedValueOnce({
        data: mockReport,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/${mockReportId}/pdf`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("application/pdf");
    });
  });

  describe("POST /", () => {
    const payload = {
      projectId: mockProjectId,
      reportDate: "2026-08-01T00:00:00.000Z",
      workSummary: "Foundation slab poured",
      workersCount: 15,
      weather: "Sunny",
    };

    it("returns 201 with created report", async () => {
      const created = { id: mockReportId, ...payload };
      vi.mocked(DailyReportService.createDailyReport).mockResolvedValueOnce({
        data: created,
      } as any);

      const response = await app.inject({
        method: "POST",
        url: "/",
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ success: true, data: created });
    });

    it("returns 404 when project not found", async () => {
      vi.mocked(DailyReportService.createDailyReport).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "POST",
        url: "/",
        payload,
      });

      expect(response.statusCode).toBe(404);
    });

    it("returns 409 Conflict when report date is duplicate", async () => {
      vi.mocked(DailyReportService.createDailyReport).mockResolvedValueOnce({
        error: "DUPLICATE",
      } as any);

      const response = await app.inject({
        method: "POST",
        url: "/",
        payload,
      });

      expect(response.statusCode).toBe(409);
    });
  });

  describe("PATCH /:id", () => {
    it("returns 200 with updated report", async () => {
      const updated = { id: mockReportId, workSummary: "Updated work notes" };
      vi.mocked(DailyReportService.updateDailyReport).mockResolvedValueOnce({
        data: updated,
      } as any);

      const response = await app.inject({
        method: "PATCH",
        url: `/${mockReportId}`,
        payload: { workSummary: "Updated work notes" },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: updated });
    });

    it("returns 404 when report not found", async () => {
      vi.mocked(DailyReportService.updateDailyReport).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "PATCH",
        url: `/${mockReportId}`,
        payload: { workSummary: "Updated work notes" },
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("POST /:id/sign-off", () => {
    it("returns 200 with signed off report", async () => {
      const signedOff = {
        id: mockReportId,
        supervisorSignOff: true,
        signedOffBy: mockUserId,
      };
      vi.mocked(DailyReportService.signOffDailyReport).mockResolvedValueOnce({
        data: signedOff,
      } as any);

      const response = await app.inject({
        method: "POST",
        url: `/${mockReportId}/sign-off`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: signedOff });
    });
  });

  describe("DELETE /:id", () => {
    it("returns 204 on successful soft delete", async () => {
      vi.mocked(DailyReportService.deleteDailyReport).mockResolvedValueOnce({
        data: true,
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/${mockReportId}`,
      });

      expect(response.statusCode).toBe(204);
    });
  });

  describe("Calendar & Intelligence Endpoints", () => {
    it("GET /projects/:projectId/calendar returns 200 with month data", async () => {
      const calendarData = [
        { id: mockReportId, date: "2026-08-01", signedOff: true },
      ];
      vi.mocked(
        DailyReportService.getDailyReportCalendar,
      ).mockResolvedValueOnce({
        data: calendarData,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/calendar?year=2026&month=8`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: calendarData });
    });

    it("GET /projects/:projectId/field-intelligence returns 200 with rollup metrics", async () => {
      const rollup = { totalReportsLogged: 10, signOffCompliancePercent: 90 };
      vi.mocked(
        DailyReportService.getProjectFieldIntelligenceRollup,
      ).mockResolvedValueOnce({
        data: rollup,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/field-intelligence`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: rollup });
    });

    it("POST /projects/:projectId/executive-summary returns 200 with summary", async () => {
      const summary = {
        projectId: mockProjectId,
        executiveSummary: "Site performance good.",
      };
      vi.mocked(
        DailyReportService.generateExecutiveSummary,
      ).mockResolvedValueOnce({
        data: summary,
      } as any);

      const response = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/executive-summary`,
        payload: { startDate: "2026-08-01T00:00:00.000Z" },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: summary });
    });
  });

  describe("Security & Validation", () => {
    it("rejects unauthorized role (Viewer) on sign-off with 403 Forbidden", async () => {
      currentRole = Role.Viewer;

      const response = await app.inject({
        method: "POST",
        url: `/${mockReportId}/sign-off`,
      });

      expect(response.statusCode).toBe(403);
    });

    it("rejects non-admin role (Manager) on delete with 403 Forbidden", async () => {
      currentRole = Role.Manager;

      const response = await app.inject({
        method: "DELETE",
        url: `/${mockReportId}`,
      });

      expect(response.statusCode).toBe(403);
    });

    it("rejects request without tenant with 400 Bad Request", async () => {
      hasTenant = false;

      const response = await app.inject({
        method: "GET",
        url: `/${mockReportId}`,
      });

      expect(response.statusCode).toBe(400);
    });

    it("rejects invalid UUID parameter with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "GET",
        url: `/invalid-uuid`,
      });

      expect(response.statusCode).toBe(400);
    });
  });
});
