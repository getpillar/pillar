/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { weatherDelayRoutes } from "@/modules/reports/routes/weather-delay.routes.js";
import * as WeatherDelayService from "@/modules/reports/services/weather-delay.service.js";

vi.mock("@/common/integrations/pdf-generator.js", () => ({
  generatePdfBuffer: vi
    .fn()
    .mockResolvedValue(Buffer.from("%PDF-1.4 mock weather pdf")),
}));

vi.mock("@/modules/reports/services/weather-delay.service.js", () => ({
  getWeatherDelays: vi.fn(),
  getWeatherDelaySummary: vi.fn(),
  getWeatherDelayById: vi.fn(),
  createWeatherDelay: vi.fn(),
  updateWeatherDelay: vi.fn(),
  deleteWeatherDelay: vi.fn(),
}));

describe("Weather Delay Routes Unit Test Suite", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";
  const mockDelayId = "44444444-4444-4444-4444-444444444444";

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

    // Decorate fastify.prisma for PDF route project lookup
    app.decorate("prisma", {
      project: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: mockProjectId, name: "Skyline Tower" }),
      },
    });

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

    await app.register(weatherDelayRoutes);
    await app.ready();
  });

  describe("GET /projects/:projectId", () => {
    it("returns 200 with list of weather delays", async () => {
      const mockDelays = [
        {
          id: mockDelayId,
          weatherType: "rain",
          hoursLost: 4,
          delayDate: "2026-08-01",
        },
      ];
      vi.mocked(WeatherDelayService.getWeatherDelays).mockResolvedValueOnce({
        data: mockDelays,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockDelays });
    });

    it("returns 200 with query filters", async () => {
      const mockDelays = [{ id: mockDelayId, weatherType: "rain" }];
      vi.mocked(WeatherDelayService.getWeatherDelays).mockResolvedValueOnce({
        data: mockDelays,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}?weatherType=rain&page=1&limit=20`,
      });

      expect(response.statusCode).toBe(200);
      expect(WeatherDelayService.getWeatherDelays).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        expect.objectContaining({ weatherType: "rain", page: 1, limit: 20 }),
      );
    });

    it("returns 404 when project not found", async () => {
      vi.mocked(WeatherDelayService.getWeatherDelays).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("GET /projects/:projectId/summary", () => {
    it("returns 200 with delay summary statistics", async () => {
      const mockSummary = {
        totalDelays: 3,
        totalHoursLost: 12,
        totalFullDaysLost: 1,
        byType: { rain: { count: 3, hoursLost: 12 } },
      };
      vi.mocked(
        WeatherDelayService.getWeatherDelaySummary,
      ).mockResolvedValueOnce({
        data: mockSummary,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/summary`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockSummary });
    });

    it("GET /projects/:projectId/summary/pdf generates and streams PDF", async () => {
      const mockSummary = {
        totalDelays: 2,
        totalHoursLost: 8,
        totalFullDaysLost: 0,
        byType: { rain: { count: 2, hoursLost: 8 } },
      };
      vi.mocked(
        WeatherDelayService.getWeatherDelaySummary,
      ).mockResolvedValueOnce({
        data: mockSummary,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/summary/pdf`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("application/pdf");
    });
  });

  describe("GET /:id", () => {
    it("returns 200 with single weather delay", async () => {
      const mockDelay = {
        id: mockDelayId,
        weatherType: "snow",
        hoursLost: 6,
      };
      vi.mocked(WeatherDelayService.getWeatherDelayById).mockResolvedValueOnce({
        data: mockDelay,
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/${mockDelayId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockDelay });
    });

    it("returns 404 when delay not found", async () => {
      vi.mocked(WeatherDelayService.getWeatherDelayById).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "GET",
        url: `/${mockDelayId}`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("POST /", () => {
    const payload = {
      projectId: mockProjectId,
      delayDate: "2026-08-01T00:00:00.000Z",
      weatherType: "rain",
      hoursLost: 4.5,
      fullDayLost: false,
      description: "Heavy rain halted framing",
    };

    it("returns 201 with created weather delay", async () => {
      const created = { id: mockDelayId, ...payload };
      vi.mocked(WeatherDelayService.createWeatherDelay).mockResolvedValueOnce({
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
      vi.mocked(WeatherDelayService.createWeatherDelay).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "POST",
        url: "/",
        payload,
      });

      expect(response.statusCode).toBe(404);
    });

    it("returns 404 when daily report not found", async () => {
      vi.mocked(WeatherDelayService.createWeatherDelay).mockResolvedValueOnce({
        error: "DAILY_REPORT_NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "POST",
        url: "/",
        payload,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("PATCH /:id", () => {
    it("returns 200 with updated weather delay", async () => {
      const updated = { id: mockDelayId, hoursLost: 6 };
      vi.mocked(WeatherDelayService.updateWeatherDelay).mockResolvedValueOnce({
        data: updated,
      } as any);

      const response = await app.inject({
        method: "PATCH",
        url: `/${mockDelayId}`,
        payload: { hoursLost: 6 },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: updated });
    });

    it("returns 404 when delay not found", async () => {
      vi.mocked(WeatherDelayService.updateWeatherDelay).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "PATCH",
        url: `/${mockDelayId}`,
        payload: { hoursLost: 6 },
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("DELETE /:id", () => {
    it("returns 204 on successful soft delete", async () => {
      vi.mocked(WeatherDelayService.deleteWeatherDelay).mockResolvedValueOnce({
        data: true,
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/${mockDelayId}`,
      });

      expect(response.statusCode).toBe(204);
    });

    it("returns 404 when delay not found", async () => {
      vi.mocked(WeatherDelayService.deleteWeatherDelay).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "DELETE",
        url: `/${mockDelayId}`,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("Security & Validation", () => {
    it("rejects unauthorized role (Viewer) on create with 403 Forbidden", async () => {
      currentRole = Role.Viewer;

      const response = await app.inject({
        method: "POST",
        url: "/",
        payload: {
          projectId: mockProjectId,
          delayDate: "2026-08-01T00:00:00.000Z",
          weatherType: "rain",
          hoursLost: 4,
        },
      });

      expect(response.statusCode).toBe(403);
    });

    it("rejects non-admin role (Manager) on delete with 403 Forbidden", async () => {
      currentRole = Role.Manager;

      const response = await app.inject({
        method: "DELETE",
        url: `/${mockDelayId}`,
      });

      expect(response.statusCode).toBe(403);
    });

    it("rejects request without tenant with 400 Bad Request", async () => {
      hasTenant = false;

      const response = await app.inject({
        method: "GET",
        url: `/${mockDelayId}`,
      });

      expect(response.statusCode).toBe(400);
    });

    it("rejects invalid UUID parameter with 400 Bad Request", async () => {
      const response = await app.inject({
        method: "GET",
        url: `/bad-uuid`,
      });

      expect(response.statusCode).toBe(400);
    });
  });
});
