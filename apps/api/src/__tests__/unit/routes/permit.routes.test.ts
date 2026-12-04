/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { permitRoutes } from "@/modules/permits/routes/permit.routes.js";
import * as PermitService from "@/modules/permits/services/permit.service.js";

// Mock PermitService
vi.mock("@/modules/permits/services/permit.service.js", () => ({
  getProjectPermits: vi.fn(),
  getPermitById: vi.fn(),
  createPermit: vi.fn(),
  updatePermit: vi.fn(),
  submitPermit: vi.fn(),
  approvePermit: vi.fn(),
  deletePermit: vi.fn(),
  getExpiringPermits: vi.fn(),
}));

describe("Permit Routes — Enterprise Schema Validation, Routing & Lifecycles", () => {
  let app: any;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;

  const mockTenantId = "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d";
  const mockUserId = "f1e2d3c4-b5a6-9876-5432-1a2b3c4d5e6f";
  const mockProjectId = "11111111-2222-3333-4444-555555555555";
  const mockPermitId = "22222222-3333-4444-5555-666666666666";

  const validCreatePayload = {
    projectId: mockProjectId,
    permitType: "Building Permit",
    permitNumber: "BP-2026-001",
    issuingAgency: "City Dept of Building Inspection",
    fees: 1250.5,
    expiresAt: "2027-01-01T00:00:00.000Z",
  };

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

    app.addHook("preHandler", async (request: any) => {
      request.tenantId = currentTenantId;
      request.userId = currentUserId;
      request.userRole = currentRole;
    });

    await app.register(permitRoutes, { prefix: "/api/v1/permits" });
    await app.ready();
  });

  const setAuthContext = (
    role: Role = Role.Manager,
    tenantId = mockTenantId,
    userId = mockUserId,
  ) => {
    currentTenantId = tenantId;
    currentUserId = userId;
    currentRole = role;
  };

  describe("GET /api/v1/permits/projects/:projectId", () => {
    it("returns paginated list with pagination headers", async () => {
      setAuthContext();
      const mockResult = {
        data: [
          {
            id: mockPermitId,
            permitType: "Building Permit",
            status: "approved",
            daysToExpiry: 120,
            isExpired: false,
            isExpiringSoon: false,
          },
        ],
        pagination: {
          total: 1,
          page: 1,
          limit: 20,
          totalPages: 1,
        },
      };

      (PermitService.getProjectPermits as any).mockResolvedValue(mockResult);

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/permits/projects/${mockProjectId}?page=1&limit=20`,
      });

      expect(res.statusCode).toBe(200);
      const json = JSON.parse(res.payload);
      expect(json.success).toBe(true);
      expect(json.data).toHaveLength(1);
      expect(json.pagination.total).toBe(1);
      expect(res.headers["x-total-count"]).toBe("1");
      expect(res.headers["x-page"]).toBe("1");
      expect(res.headers["x-limit"]).toBe("20");
    });

    it("rejects invalid projectId param", async () => {
      setAuthContext();
      const res = await app.inject({
        method: "GET",
        url: "/api/v1/permits/projects/not-a-uuid",
      });

      expect(res.statusCode).toBe(400);
      const json = JSON.parse(res.payload);
      expect(json.error.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("GET /api/v1/permits/expiring", () => {
    it("correctly routes to expiring permits without triggering /:id UUID conflict", async () => {
      setAuthContext();
      const mockResult = {
        data: [
          {
            id: mockPermitId,
            permitType: "Fire Safety Permit",
            status: "approved",
            daysToExpiry: 15,
            isExpired: false,
            isExpiringSoon: true,
          },
        ],
        pagination: {
          total: 1,
          page: 1,
          limit: 50,
          totalPages: 1,
        },
      };

      (PermitService.getExpiringPermits as any).mockResolvedValue(mockResult);

      const res = await app.inject({
        method: "GET",
        url: "/api/v1/permits/expiring?days=30",
      });

      expect(res.statusCode).toBe(200);
      const json = JSON.parse(res.payload);
      expect(json.success).toBe(true);
      expect(json.data[0].permitType).toBe("Fire Safety Permit");
      expect(PermitService.getExpiringPermits).toHaveBeenCalledWith(
        mockTenantId,
        expect.objectContaining({ days: 30 }),
        expect.objectContaining({
          userId: mockUserId,
          userRole: Role.Manager,
        }),
      );
    });
  });

  describe("GET /api/v1/permits/:id", () => {
    it("returns single permit when found", async () => {
      setAuthContext();
      (PermitService.getPermitById as any).mockResolvedValue({
        data: {
          id: mockPermitId,
          permitType: "Building Permit",
          status: "pending",
        },
      });

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/permits/${mockPermitId}`,
      });

      expect(res.statusCode).toBe(200);
      const json = JSON.parse(res.payload);
      expect(json.data.id).toBe(mockPermitId);
    });

    it("returns 404 when permit does not exist", async () => {
      setAuthContext();
      (PermitService.getPermitById as any).mockResolvedValue({
        error: "NOT_FOUND",
      });

      const res = await app.inject({
        method: "GET",
        url: `/api/v1/permits/${mockPermitId}`,
      });

      expect(res.statusCode).toBe(404);
      const json = JSON.parse(res.payload);
      expect(json.error.code).toBe("NOT_FOUND");
    });
  });

  describe("POST /api/v1/permits", () => {
    it("creates permit successfully with 201 status", async () => {
      setAuthContext(Role.Manager);
      (PermitService.createPermit as any).mockResolvedValue({
        data: {
          id: mockPermitId,
          ...validCreatePayload,
          status: "pending",
        },
      });

      const res = await app.inject({
        method: "POST",
        url: "/api/v1/permits",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(201);
      const json = JSON.parse(res.payload);
      expect(json.data.id).toBe(mockPermitId);
      expect(PermitService.createPermit).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: mockTenantId,
          permitType: "Building Permit",
        }),
      );
    });

    it("returns 400 VALIDATION_ERROR when permitType is missing", async () => {
      setAuthContext(Role.Manager);
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/permits",
        payload: {
          projectId: mockProjectId,
        },
      });

      expect(res.statusCode).toBe(400);
      const json = JSON.parse(res.payload);
      expect(json.error.code).toBe("VALIDATION_ERROR");
      expect(PermitService.createPermit).not.toHaveBeenCalled();
    });

    it("returns 403 when user lacks required role", async () => {
      setAuthContext(Role.Viewer);
      const res = await app.inject({
        method: "POST",
        url: "/api/v1/permits",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(403);
    });
  });

  describe("PATCH /api/v1/permits/:id", () => {
    it("updates permit fields and returns 200", async () => {
      setAuthContext(Role.Manager);
      const updatePayload = {
        status: "under_review",
        notes: "Architectural drawings under review",
      };
      (PermitService.updatePermit as any).mockResolvedValue({
        data: {
          id: mockPermitId,
          status: "under_review",
          notes: "Architectural drawings under review",
        },
      });

      const res = await app.inject({
        method: "PATCH",
        url: `/api/v1/permits/${mockPermitId}`,
        payload: updatePayload,
      });

      expect(res.statusCode).toBe(200);
      const json = JSON.parse(res.payload);
      expect(json.success).toBe(true);
      expect(json.data.status).toBe("under_review");
      expect(PermitService.updatePermit).toHaveBeenCalledWith(
        mockPermitId,
        mockTenantId,
        updatePayload,
      );
    });

    it("returns 404 when permit is not found", async () => {
      setAuthContext(Role.Manager);
      (PermitService.updatePermit as any).mockResolvedValue({
        error: "NOT_FOUND",
      });

      const res = await app.inject({
        method: "PATCH",
        url: `/api/v1/permits/${mockPermitId}`,
        payload: { notes: "Updated notes" },
      });

      expect(res.statusCode).toBe(404);
    });

    it("returns 400 on invalid update payload", async () => {
      setAuthContext(Role.Manager);

      const res = await app.inject({
        method: "PATCH",
        url: `/api/v1/permits/${mockPermitId}`,
        payload: { reminderDays: 500 },
      });

      expect(res.statusCode).toBe(400);
      expect(PermitService.updatePermit).not.toHaveBeenCalled();
    });

    it("returns 403 when viewer attempts to update permit", async () => {
      setAuthContext(Role.Viewer);

      const res = await app.inject({
        method: "PATCH",
        url: `/api/v1/permits/${mockPermitId}`,
        payload: { notes: "Attempt" },
      });

      expect(res.statusCode).toBe(403);
    });
  });

  describe("POST /api/v1/permits/:id/submit", () => {
    it("submits pending permit and returns 200", async () => {
      setAuthContext(Role.Manager);
      (PermitService.submitPermit as any).mockResolvedValue({
        data: {
          id: mockPermitId,
          status: "submitted",
        },
      });

      const res = await app.inject({
        method: "POST",
        url: `/api/v1/permits/${mockPermitId}/submit`,
      });

      expect(res.statusCode).toBe(200);
      const json = JSON.parse(res.payload);
      expect(json.data.status).toBe("submitted");
      expect(PermitService.submitPermit).toHaveBeenCalledWith(
        mockPermitId,
        mockTenantId,
      );
    });

    it("returns 400 INVALID_STATE when permit is missing or not pending", async () => {
      setAuthContext(Role.Manager);
      (PermitService.submitPermit as any).mockResolvedValue({
        error: "INVALID_STATE",
      });

      const res = await app.inject({
        method: "POST",
        url: `/api/v1/permits/${mockPermitId}/submit`,
      });

      expect(res.statusCode).toBe(400);
      const json = JSON.parse(res.payload);
      expect(json.error.code).toBe("INVALID_STATE");
    });

    it("returns 403 when viewer attempts to submit permit", async () => {
      setAuthContext(Role.Viewer);

      const res = await app.inject({
        method: "POST",
        url: `/api/v1/permits/${mockPermitId}/submit`,
      });

      expect(res.statusCode).toBe(403);
    });
  });

  describe("POST /api/v1/permits/:id/approve", () => {
    it("validates body and transitions status to approved", async () => {
      setAuthContext(Role.Admin);
      (PermitService.approvePermit as any).mockResolvedValue({
        data: {
          id: mockPermitId,
          status: "approved",
          permitNumber: "APPROVED-001",
        },
      });

      const res = await app.inject({
        method: "POST",
        url: `/api/v1/permits/${mockPermitId}/approve`,
        payload: {
          permitNumber: "APPROVED-001",
          expiresAt: "2027-12-31T00:00:00.000Z",
        },
      });

      expect(res.statusCode).toBe(200);
      const json = JSON.parse(res.payload);
      expect(json.data.status).toBe("approved");
    });

    it("returns 400 INVALID_STATE when permit is in wrong status for approval", async () => {
      setAuthContext(Role.Admin);
      (PermitService.approvePermit as any).mockResolvedValue({
        error: "INVALID_STATE",
      });

      const res = await app.inject({
        method: "POST",
        url: `/api/v1/permits/${mockPermitId}/approve`,
        payload: {},
      });

      expect(res.statusCode).toBe(400);
      const json = JSON.parse(res.payload);
      expect(json.error.code).toBe("INVALID_STATE");
    });
  });

  describe("DELETE /api/v1/permits/:id", () => {
    it("soft deletes permit with 204 No Content for Admin/Owner", async () => {
      setAuthContext(Role.Admin);
      (PermitService.deletePermit as any).mockResolvedValue({
        data: true,
      });

      const res = await app.inject({
        method: "DELETE",
        url: `/api/v1/permits/${mockPermitId}`,
      });

      expect(res.statusCode).toBe(204);
      expect(res.payload).toBe("");
    });

    it("forbids non-Admin/Owner roles from deleting", async () => {
      setAuthContext(Role.Member);
      const res = await app.inject({
        method: "DELETE",
        url: `/api/v1/permits/${mockPermitId}`,
      });

      expect(res.statusCode).toBe(403);
    });
  });
});
