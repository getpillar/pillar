/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { progressReportRoutes } from "@/modules/reports/routes/progress-report.routes.js";
import * as ProgressReportService from "@/modules/reports/services/progress-report.service.js";

vi.mock("@/common/integrations/pdf-generator.js", () => ({
  generatePdfBuffer: vi
    .fn()
    .mockResolvedValue(Buffer.from("%PDF-1.4 mock progress")),
}));

vi.mock("@/modules/reports/services/progress-report.service.js", () => ({
  generateReport: vi.fn(),
}));

describe("Progress Report Routes Unit Test Suite", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";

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

    await app.register(progressReportRoutes);
    await app.ready();
  });

  describe("GET /projects/:projectId/weekly", () => {
    it("returns 200 with weekly progress metrics", async () => {
      const mockReport = {
        period: "weekly",
        tasks: { completed: 5, inProgress: 3, blocked: 0 },
        expenses: { total: 15000 },
        changeOrders: { totalValue: 5000 },
        safety: { incidentCount: 0 },
      };
      vi.mocked(ProgressReportService.generateReport).mockResolvedValueOnce({
        data: mockReport,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/weekly`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockReport });
    });

    it("returns 200 with weekStart query parameter", async () => {
      const mockReport = { period: "weekly" };
      vi.mocked(ProgressReportService.generateReport).mockResolvedValueOnce({
        data: mockReport,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/weekly?weekStart=2026-08-03`,
      });

      expect(response.statusCode).toBe(200);
      expect(ProgressReportService.generateReport).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        expect.any(Date),
        expect.any(Date),
        "weekly",
      );
    });

    it("returns 404 when project not found", async () => {
      vi.mocked(ProgressReportService.generateReport).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/weekly`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("GET /projects/:projectId/monthly", () => {
    it("returns 200 with monthly progress metrics", async () => {
      const mockReport = {
        period: "monthly",
        tasks: { completed: 20, inProgress: 8, blocked: 1 },
      };
      vi.mocked(ProgressReportService.generateReport).mockResolvedValueOnce({
        data: mockReport,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/monthly`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockReport });
    });

    it("returns 200 with month query parameter", async () => {
      const mockReport = { period: "monthly" };
      vi.mocked(ProgressReportService.generateReport).mockResolvedValueOnce({
        data: mockReport,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/monthly?month=2026-08`,
      });

      expect(response.statusCode).toBe(200);
      expect(ProgressReportService.generateReport).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        expect.any(Date),
        expect.any(Date),
        "monthly",
      );
    });

    it("returns 404 when project not found", async () => {
      vi.mocked(ProgressReportService.generateReport).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/monthly`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("PDF Downloads", () => {
    const mockReport = {
      project: { name: "Harbor View" },
      tasks: { completed: 10, inProgress: 4, blocked: 0 },
      expenses: { total: 25000 },
      changeOrders: { totalValue: 8000 },
      safety: { incidentCount: 0 },
    };

    it("GET /projects/:projectId/weekly/pdf downloads weekly PDF", async () => {
      vi.mocked(ProgressReportService.generateReport).mockResolvedValueOnce({
        data: mockReport,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/weekly/pdf`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("application/pdf");
    });

    it("GET /projects/:projectId/monthly/pdf downloads monthly PDF", async () => {
      vi.mocked(ProgressReportService.generateReport).mockResolvedValueOnce({
        data: mockReport,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/monthly/pdf`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("application/pdf");
    });
  });

  describe("Security & Validation", () => {
    it("rejects request without tenant with 400 Bad Request", async () => {
      hasTenant = false;

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/weekly`,
      });

      expect(response.statusCode).toBe(400);
    });

    it("rejects invalid UUID parameter with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "GET",
        url: `/projects/not-a-uuid/weekly`,
      });

      expect(response.statusCode).toBe(400);
    });
  });
});
