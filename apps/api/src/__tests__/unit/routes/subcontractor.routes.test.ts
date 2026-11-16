/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { subcontractorRoutes } from "@/modules/subcontractors/routes/subcontractor.routes.js";
import * as SubcontractorService from "@/modules/subcontractors/services/subcontractor.service.js";
import * as GenomeService from "@/modules/subcontractors/services/genome.service.js";

// Mock Subcontractor Service
vi.mock("@/modules/subcontractors/services/subcontractor.service.js", () => ({
  getSubcontractors: vi.fn(),
  getTradesList: vi.fn(),
  getExpiringCompliance: vi.fn(),
  getSubcontractorById: vi.fn(),
  createSubcontractor: vi.fn(),
  updateSubcontractor: vi.fn(),
  deleteSubcontractor: vi.fn(),
  enablePortalAccess: vi.fn(),
  disablePortalAccess: vi.fn(),
  savePrequalificationData: vi.fn(),
  getPrequalificationStatus: vi.fn(),
  getVendorScorecard: vi.fn(),
}));

// Mock Genome Service
vi.mock("@/modules/subcontractors/services/genome.service.js", () => ({
  getSubcontractorGenome: vi.fn(),
  calculateSubcontractorGenome: vi.fn(),
}));

describe("Subcontractor Routes Unit Test Suite (/subcontractors)", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockSubcontractorId = "33333333-3333-3333-3333-333333333333";

  let app: any;
  let currentRole: Role | undefined;
  let hasTenant: boolean;
  let hasUser: boolean;

  const validCreatePayload = {
    companyName: "Apex Steel Erectors",
    contactName: "John Apex",
    email: "john@apexsteel.com",
    phone: "555-0199",
    trade: "Steel",
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;
    hasTenant = true;
    hasUser = true;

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
      req.userId = hasUser ? mockUserId : undefined;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(subcontractorRoutes, { prefix: "/subcontractors" });
    await app.ready();
  });

  // ==========================================
  // 1. Authentication & Security Hooks
  // ==========================================

  describe("Authentication & Tenant Scoping Guards", () => {
    it("returns 400 when tenant is missing from context", async () => {
      hasTenant = false;
      const res = await app.inject({
        method: "GET",
        url: "/subcontractors",
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
    });

    it("returns 401 when user is missing from context", async () => {
      hasUser = false;
      const res = await app.inject({
        method: "GET",
        url: "/subcontractors",
      });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe("UNAUTHORIZED");
    });
  });

  // ==========================================
  // 2. GET /subcontractors (List & Filtering)
  // ==========================================

  describe("GET /subcontractors", () => {
    it("returns 200 with list of subcontractors and pagination", async () => {
      const mockResult = {
        data: {
          items: [
            {
              id: mockSubcontractorId,
              companyName: "Apex Steel",
              trade: "Steel",
            },
          ],
          pagination: { page: 1, limit: 25, total: 1, totalPages: 1 },
          meta: { page: 1, limit: 25, total: 1, totalPages: 1 },
        },
      };

      vi.mocked(SubcontractorService.getSubcontractors).mockResolvedValueOnce(
        mockResult as any,
      );

      const res = await app.inject({
        method: "GET",
        url: "/subcontractors?trade=Steel&page=1&limit=25",
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: mockResult.data });
      expect(SubcontractorService.getSubcontractors).toHaveBeenCalledWith(
        mockTenantId,
        expect.objectContaining({
          trade: "Steel",
          page: 1,
          limit: 25,
        }),
      );
    });

    it("returns 400 Bad Request on invalid pagination query", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/subcontractors?page=0",
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ==========================================
  // 3. GET /subcontractors/trades/list & compliance
  // ==========================================

  describe("GET /subcontractors/trades/list", () => {
    it("returns 200 with trades aggregation", async () => {
      const mockTrades = [{ trade: "Electrical", count: 5 }];
      vi.mocked(SubcontractorService.getTradesList).mockResolvedValueOnce({
        data: mockTrades,
      } as any);

      const res = await app.inject({
        method: "GET",
        url: "/subcontractors/trades/list",
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: mockTrades });
    });
  });

  describe("GET /subcontractors/compliance/expiring", () => {
    it("returns 200 with expiring compliance items", async () => {
      const mockExpiring = [
        { id: mockSubcontractorId, insuranceExpired: true },
      ];
      vi.mocked(
        SubcontractorService.getExpiringCompliance,
      ).mockResolvedValueOnce({
        data: mockExpiring,
      } as any);

      const res = await app.inject({
        method: "GET",
        url: "/subcontractors/compliance/expiring",
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: mockExpiring });
    });
  });

  // ==========================================
  // 4. GET /subcontractors/:id
  // ==========================================

  describe("GET /subcontractors/:id", () => {
    it("returns 200 with subcontractor details", async () => {
      const mockSub = { id: mockSubcontractorId, companyName: "Apex Steel" };
      vi.mocked(
        SubcontractorService.getSubcontractorById,
      ).mockResolvedValueOnce({
        data: mockSub,
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/subcontractors/${mockSubcontractorId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: mockSub });
    });

    it("returns 404 when subcontractor is not found", async () => {
      vi.mocked(
        SubcontractorService.getSubcontractorById,
      ).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/subcontractors/${mockSubcontractorId}`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("returns 400 Bad Request on invalid UUID parameter", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/subcontractors/invalid-uuid",
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ==========================================
  // 5. POST /subcontractors (Create)
  // ==========================================

  describe("POST /subcontractors", () => {
    it("creates subcontractor and returns 201 for Admin", async () => {
      const created = { id: mockSubcontractorId, ...validCreatePayload };
      vi.mocked(SubcontractorService.createSubcontractor).mockResolvedValueOnce(
        {
          data: created,
        } as any,
      );

      const res = await app.inject({
        method: "POST",
        url: "/subcontractors",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(201);
      expect(res.json()).toEqual({ success: true, data: created });
    });

    it("returns 403 Forbidden for Viewer role", async () => {
      currentRole = Role.Viewer;
      const res = await app.inject({
        method: "POST",
        url: "/subcontractors",
        payload: validCreatePayload,
      });
      expect(res.statusCode).toBe(403);
    });

    it("returns 403 Forbidden for Member role", async () => {
      currentRole = Role.Member;
      const res = await app.inject({
        method: "POST",
        url: "/subcontractors",
        payload: validCreatePayload,
      });
      expect(res.statusCode).toBe(403);
    });

    it("returns 409 Conflict when duplicate email exists", async () => {
      vi.mocked(SubcontractorService.createSubcontractor).mockResolvedValueOnce(
        {
          error: "CONFLICT",
          message: "A subcontractor with this email already exists",
        } as any,
      );

      const res = await app.inject({
        method: "POST",
        url: "/subcontractors",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe("EMAIL_CONFLICT");
    });

    it("returns 400 Bad Request when required name is missing", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/subcontractors",
        payload: { email: "invalid@apex.com" },
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ==========================================
  // 6. PATCH /subcontractors/:id (Update)
  // ==========================================

  describe("PATCH /subcontractors/:id", () => {
    it("updates subcontractor and returns 200 for Manager", async () => {
      currentRole = Role.Manager;
      const updated = { id: mockSubcontractorId, companyName: "Updated Name" };
      vi.mocked(SubcontractorService.updateSubcontractor).mockResolvedValueOnce(
        {
          data: updated,
        } as any,
      );

      const res = await app.inject({
        method: "PATCH",
        url: `/subcontractors/${mockSubcontractorId}`,
        payload: { companyName: "Updated Name" },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: updated });
    });

    it("returns 403 Forbidden for Viewer role", async () => {
      currentRole = Role.Viewer;
      const res = await app.inject({
        method: "PATCH",
        url: `/subcontractors/${mockSubcontractorId}`,
        payload: { companyName: "Updated Name" },
      });
      expect(res.statusCode).toBe(403);
    });

    it("returns 404 when updating non-existent subcontractor", async () => {
      vi.mocked(SubcontractorService.updateSubcontractor).mockResolvedValueOnce(
        {
          error: "NOT_FOUND",
        } as any,
      );

      const res = await app.inject({
        method: "PATCH",
        url: `/subcontractors/${mockSubcontractorId}`,
        payload: { companyName: "Updated Name" },
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ==========================================
  // 7. DELETE /subcontractors/:id (Delete)
  // ==========================================

  describe("DELETE /subcontractors/:id", () => {
    it("soft deletes subcontractor and returns 204 for Admin", async () => {
      vi.mocked(SubcontractorService.deleteSubcontractor).mockResolvedValueOnce(
        {
          data: true,
        } as any,
      );

      const res = await app.inject({
        method: "DELETE",
        url: `/subcontractors/${mockSubcontractorId}`,
      });

      expect(res.statusCode).toBe(204);
    });

    it("returns 403 Forbidden for Manager role (only Owner/Admin can delete)", async () => {
      currentRole = Role.Manager;
      const res = await app.inject({
        method: "DELETE",
        url: `/subcontractors/${mockSubcontractorId}`,
      });
      expect(res.statusCode).toBe(403);
    });

    it("returns 404 when deleting non-existent subcontractor", async () => {
      vi.mocked(SubcontractorService.deleteSubcontractor).mockResolvedValueOnce(
        {
          error: "NOT_FOUND",
        } as any,
      );

      const res = await app.inject({
        method: "DELETE",
        url: `/subcontractors/${mockSubcontractorId}`,
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ==========================================
  // 8. Portal Access Endpoints
  // ==========================================

  describe("Portal Access Credentials", () => {
    it("POST /subcontractors/:id/portal-access returns 200 with credentials", async () => {
      const creds = { rawSecret: "secret-token-12345" };
      vi.mocked(SubcontractorService.enablePortalAccess).mockResolvedValueOnce({
        data: creds,
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/subcontractors/${mockSubcontractorId}/portal-access`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: creds });
    });

    it("DELETE /subcontractors/:id/portal-access revokes credentials with 200", async () => {
      vi.mocked(SubcontractorService.disablePortalAccess).mockResolvedValueOnce(
        {
          data: true,
        } as any,
      );

      const res = await app.inject({
        method: "DELETE",
        url: `/subcontractors/${mockSubcontractorId}/portal-access`,
      });

      expect(res.statusCode).toBe(200);
    });

    it("returns 403 Forbidden for Member attempting portal credentials change", async () => {
      currentRole = Role.Member;
      const res = await app.inject({
        method: "POST",
        url: `/subcontractors/${mockSubcontractorId}/portal-access`,
      });
      expect(res.statusCode).toBe(403);
    });
  });

  // ==========================================
  // 9. Performance Genome Endpoints
  // ==========================================

  describe("Genome Endpoints", () => {
    it("GET /subcontractors/:id/genome returns 200 with genome record", async () => {
      const genome = {
        subcontractorId: mockSubcontractorId,
        overallScore: 92,
        onTimeScore: 90,
      };
      vi.mocked(GenomeService.getSubcontractorGenome).mockResolvedValueOnce({
        data: genome,
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/subcontractors/${mockSubcontractorId}/genome`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: genome });
    });

    it("POST /subcontractors/:id/genome/recalculate recalculates score", async () => {
      vi.mocked(
        SubcontractorService.getSubcontractorById,
      ).mockResolvedValueOnce({
        data: { id: mockSubcontractorId },
      } as any);
      const updatedGenome = {
        subcontractorId: mockSubcontractorId,
        overallScore: 95,
      };
      vi.mocked(
        GenomeService.calculateSubcontractorGenome,
      ).mockResolvedValueOnce(updatedGenome as any);

      const res = await app.inject({
        method: "POST",
        url: `/subcontractors/${mockSubcontractorId}/genome/recalculate`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: updatedGenome });
    });

    it("POST /subcontractors/:id/genome/recalculate returns 404 when subcontractor does not exist", async () => {
      vi.mocked(
        SubcontractorService.getSubcontractorById,
      ).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/subcontractors/${mockSubcontractorId}/genome/recalculate`,
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ==========================================
  // 10. Prequalification & Scorecard Endpoints
  // ==========================================

  describe("Prequalification & Scorecard Endpoints", () => {
    it("POST /subcontractors/:id/prequalify evaluates criteria and returns 200", async () => {
      const prequalResult = {
        status: "approved",
        score: 88,
        rating: "A",
      };
      vi.mocked(
        SubcontractorService.savePrequalificationData,
      ).mockResolvedValueOnce({
        data: prequalResult,
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/subcontractors/${mockSubcontractorId}/prequalify`,
        payload: {
          emrRating: 0.85,
          safetyIncidentsCount: 0,
          workingCapital: 500000,
          singleProjectBondingLimit: 2000000,
          aggregateBondingLimit: 5000000,
          bankReferenceApproved: true,
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: prequalResult });
    });

    it("GET /subcontractors/:id/prequalify returns prequalification status", async () => {
      const prequalStatus = { status: "approved", rating: "A" };
      vi.mocked(
        SubcontractorService.getPrequalificationStatus,
      ).mockResolvedValueOnce({
        data: prequalStatus,
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/subcontractors/${mockSubcontractorId}/prequalify`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: prequalStatus });
    });

    it("GET /subcontractors/:id/scorecard returns full vendor scorecard", async () => {
      const scorecard = {
        subcontractor: { id: mockSubcontractorId, companyName: "Apex Steel" },
        metrics: { onTimePercentage: 94 },
      };
      vi.mocked(SubcontractorService.getVendorScorecard).mockResolvedValueOnce({
        data: scorecard,
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/subcontractors/${mockSubcontractorId}/scorecard`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ success: true, data: scorecard });
    });
  });
});
