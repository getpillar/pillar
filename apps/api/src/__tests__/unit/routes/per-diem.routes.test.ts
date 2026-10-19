/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { perDiemRoutes } from "@/modules/finance/routes/per-diem.routes.js";
import * as PerDiemService from "@/modules/finance/services/per-diem.service.js";

// Mock PerDiemService
vi.mock("@/modules/finance/services/per-diem.service.js", () => ({
  getGsaRates: vi.fn(),
  calculatePerDiem: vi.fn(),
  getProjectPerDiemRecords: vi.fn(),
  createPerDiemRecord: vi.fn(),
  submitPerDiemRecord: vi.fn(),
  approvePerDiemRecord: vi.fn(),
  deletePerDiemRecord: vi.fn(),
}));

describe("Per-Diem Routes — Tenant Guard & Protection", () => {
  let app: any;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;

  const mockTenantId = "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d";
  const mockUserId = "f1e2d3c4-b5a6-9876-5432-1a2b3c4d5e6f";
  const mockProjectId = "11111111-2222-3333-4444-555555555555";
  const mockWorkerId = "22222222-3333-4444-5555-666666666666";
  const mockRecordId = "33333333-4444-5555-6666-777777777777";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentTenantId = undefined;
    currentUserId = undefined;
    currentRole = undefined;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);
    app.decorate("requireIdempotency", async () => {});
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

    await app.register(perDiemRoutes, { prefix: "/per-diem" });
    await app.ready();
  });

  describe("GET /per-diem/rates/:zipCode", () => {
    it("rejects request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "GET",
        url: "/per-diem/rates/10001",
      });

      expect(res.statusCode).toBe(400);
      const json = res.json();
      expect(json.error.code).toBe("NO_TENANT");
      expect(PerDiemService.getGsaRates).not.toHaveBeenCalled();
    });

    it("allows rate lookup when tenant context is present", async () => {
      currentTenantId = mockTenantId;
      const mockRate = {
        zipCode: "10001",
        city: "New York City",
        state: "NY",
        county: "New York",
        lodging: 258,
        meals: 74,
        incidentals: 5,
        fiscalYear: 2026,
      };

      vi.mocked(PerDiemService.getGsaRates).mockResolvedValueOnce({
        data: mockRate as any,
      });

      const res = await app.inject({
        method: "GET",
        url: "/per-diem/rates/10001",
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockRate);
      expect(PerDiemService.getGsaRates).toHaveBeenCalledWith("10001");
    });

    it("rejects invalid zip code format (400 BAD_REQUEST)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: "/per-diem/rates/invalid-zip",
      });

      expect(res.statusCode).toBe(400);
      expect(PerDiemService.getGsaRates).not.toHaveBeenCalled();
    });
  });

  describe("POST /per-diem/calculate", () => {
    const validCalcPayload = {
      jobSiteZip: "10001",
      startDate: "2026-06-01",
      endDate: "2026-06-05",
    };

    it("rejects calculate request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "POST",
        url: "/per-diem/calculate",
        payload: validCalcPayload,
      });

      expect(res.statusCode).toBe(400);
      const json = res.json();
      expect(json.error.code).toBe("NO_TENANT");
      expect(PerDiemService.calculatePerDiem).not.toHaveBeenCalled();
    });

    it("allows calculation when tenant context is present", async () => {
      currentTenantId = mockTenantId;
      const mockCalcResult = {
        totalDays: 5,
        rate: {
          zipCode: "10001",
          lodging: 258,
          meals: 74,
          incidentals: 5,
        },
        firstLastDayRate: 55.5,
        totalLodging: 1032,
        totalMeals: 333,
        totalIncidentals: 25,
        totalAmount: 1390,
      };

      vi.mocked(PerDiemService.calculatePerDiem).mockResolvedValueOnce({
        data: mockCalcResult as any,
      });

      const res = await app.inject({
        method: "POST",
        url: "/per-diem/calculate",
        payload: validCalcPayload,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockCalcResult);
      expect(PerDiemService.calculatePerDiem).toHaveBeenCalledWith(
        validCalcPayload,
      );
    });

    it("returns BAD_REQUEST when service calculation fails", async () => {
      currentTenantId = mockTenantId;

      vi.mocked(PerDiemService.calculatePerDiem).mockResolvedValueOnce({
        error: "BAD_REQUEST",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: "/per-diem/calculate",
        payload: validCalcPayload,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("BAD_REQUEST");
    });
  });

  describe("GET /per-diem/projects/:projectId", () => {
    it("rejects request without tenant context", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "GET",
        url: `/per-diem/projects/${mockProjectId}`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
    });

    it("returns project per diem records with valid tenant using default pagination", async () => {
      currentTenantId = mockTenantId;
      vi.mocked(PerDiemService.getProjectPerDiemRecords).mockResolvedValueOnce({
        data: [{ id: mockRecordId }] as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/per-diem/projects/${mockProjectId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(PerDiemService.getProjectPerDiemRecords).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        { page: 1, limit: 20 },
      );
    });

    it("supports legacy /project/:projectId route alias", async () => {
      currentTenantId = mockTenantId;
      vi.mocked(PerDiemService.getProjectPerDiemRecords).mockResolvedValueOnce({
        data: [{ id: mockRecordId }] as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/per-diem/project/${mockProjectId}?page=2&limit=10`,
      });

      expect(res.statusCode).toBe(200);
      expect(PerDiemService.getProjectPerDiemRecords).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        { page: 2, limit: 10 },
      );
    });
  });

  describe("POST /per-diem/", () => {
    const validCreatePayload = {
      projectId: mockProjectId,
      workerId: mockWorkerId,
      startDate: "2026-06-01",
      endDate: "2026-06-05",
      jobSiteZip: "10001",
    };

    it("rejects create request without tenant context", async () => {
      currentTenantId = undefined;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const res = await app.inject({
        method: "POST",
        url: "/per-diem",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
    });

    it("rejects create request without sufficient role", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "POST",
        url: "/per-diem",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(403);
    });

    it("creates per diem record for authorized role and tenant", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      vi.mocked(PerDiemService.createPerDiemRecord).mockResolvedValueOnce({
        data: { id: mockRecordId, ...validCreatePayload } as any,
      });

      const res = await app.inject({
        method: "POST",
        url: "/per-diem",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(201);
      expect(PerDiemService.createPerDiemRecord).toHaveBeenCalledWith({
        ...validCreatePayload,
        tenantId: mockTenantId,
        userId: mockUserId,
      });
    });
  });

  describe("POST /per-diem/:id/submit", () => {
    it("rejects submit request without tenant context", async () => {
      currentTenantId = undefined;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "POST",
        url: `/per-diem/${mockRecordId}/submit`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
    });

    it("submits per diem record for authorized role", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      vi.mocked(PerDiemService.submitPerDiemRecord).mockResolvedValueOnce({
        data: { id: mockRecordId, status: "submitted" } as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/per-diem/${mockRecordId}/submit`,
      });

      expect(res.statusCode).toBe(200);
      expect(PerDiemService.submitPerDiemRecord).toHaveBeenCalledWith(
        mockRecordId,
        mockTenantId,
      );
    });
  });

  describe("POST /per-diem/:id/approve", () => {
    it("rejects approve request when user has only Member role", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "POST",
        url: `/per-diem/${mockRecordId}/approve`,
      });

      expect(res.statusCode).toBe(403);
    });

    it("approves per diem record when user is Manager", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      vi.mocked(PerDiemService.approvePerDiemRecord).mockResolvedValueOnce({
        data: { id: mockRecordId, status: "approved" } as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/per-diem/${mockRecordId}/approve`,
      });

      expect(res.statusCode).toBe(200);
      expect(PerDiemService.approvePerDiemRecord).toHaveBeenCalledWith(
        mockRecordId,
        mockTenantId,
        mockUserId,
      );
    });
  });

  describe("DELETE /per-diem/:id", () => {
    it("rejects delete request without authenticated user (401 UNAUTHORIZED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = undefined;
      currentRole = Role.Admin;

      const res = await app.inject({
        method: "DELETE",
        url: `/per-diem/${mockRecordId}`,
      });

      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe("UNAUTHORIZED");
      expect(PerDiemService.deletePerDiemRecord).not.toHaveBeenCalled();
    });

    it("rejects delete request when user is Manager", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const res = await app.inject({
        method: "DELETE",
        url: `/per-diem/${mockRecordId}`,
      });

      expect(res.statusCode).toBe(403);
    });

    it("rejects delete request when id is not a valid UUID", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const res = await app.inject({
        method: "DELETE",
        url: "/per-diem/not-a-uuid",
      });

      expect(res.statusCode).toBe(400);
      expect(PerDiemService.deletePerDiemRecord).not.toHaveBeenCalled();
    });

    it("returns 404 when record to delete is not found", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      vi.mocked(PerDiemService.deletePerDiemRecord).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "DELETE",
        url: `/per-diem/${mockRecordId}`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("deletes per diem record when user is Admin", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      vi.mocked(PerDiemService.deletePerDiemRecord).mockResolvedValueOnce({
        data: true,
      });

      const res = await app.inject({
        method: "DELETE",
        url: `/per-diem/${mockRecordId}`,
      });

      expect(res.statusCode).toBe(204);
      expect(PerDiemService.deletePerDiemRecord).toHaveBeenCalledWith(
        mockRecordId,
        mockTenantId,
      );
    });
  });
});
