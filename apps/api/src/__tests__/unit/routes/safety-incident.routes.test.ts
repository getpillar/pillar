/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { safetyIncidentRoutes } from "@/modules/field-ops/routes/safety-incident.routes.js";
import * as SafetyIncidentService from "@/modules/field-ops/services/safety-incident.service.js";

// Mock SafetyIncidentService
vi.mock("@/modules/field-ops/services/safety-incident.service.js", () => ({
  getSafetyIncidents: vi.fn(),
  getSafetyIncidentsByProject: vi.fn(),
  getSafetyIncidentById: vi.fn(),
  createSafetyIncident: vi.fn(),
  updateSafetyIncident: vi.fn(),
  investigateSafetyIncident: vi.fn(),
  resolveSafetyIncident: vi.fn(),
  deleteSafetyIncident: vi.fn(),
}));

describe("Safety Incident Routes — Tenant Guard, Auth, Type Filter & Operations", () => {
  let app: any;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;

  const mockTenantId = "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d";
  const mockUserId = "f1e2d3c4-b5a6-9876-5432-1a2b3c4d5e6f";
  const mockProjectId = "11111111-2222-3333-4444-555555555555";
  const mockIncidentId = "33333333-4444-5555-6666-777777777777";

  const validCreatePayload = {
    projectId: mockProjectId,
    title: "Tripping Hazard",
    description: "Worker slipped on loose gravel near loading dock",
    incidentType: "near_miss",
    incidentDate: "2026-03-10T10:00:00.000Z",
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

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = currentTenantId;
      req.userId = currentUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(safetyIncidentRoutes, { prefix: "/safety-incidents" });
    await app.ready();
  });

  // 1. GET /safety-incidents
  describe("GET /safety-incidents", () => {
    it("rejects request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "GET",
        url: "/safety-incidents",
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
      expect(SafetyIncidentService.getSafetyIncidents).not.toHaveBeenCalled();
    });

    it("returns list of safety incidents", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;
      const mockList = [{ id: mockIncidentId, ...validCreatePayload }];
      vi.mocked(SafetyIncidentService.getSafetyIncidents).mockResolvedValueOnce(
        {
          data: mockList as any,
        },
      );

      const res = await app.inject({
        method: "GET",
        url: "/safety-incidents?type=near_miss&status=reported",
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockList);
      expect(SafetyIncidentService.getSafetyIncidents).toHaveBeenCalledWith(
        mockTenantId,
        { type: "near_miss", status: "reported" },
      );
    });
  });

  // 2. GET /safety-incidents/projects/:projectId (Point 5 / #12: type filter test)
  describe("GET /safety-incidents/projects/:projectId", () => {
    it("rejects invalid projectId (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: "/safety-incidents/projects/not-a-uuid",
      });

      expect(res.statusCode).toBe(400);
      expect(
        SafetyIncidentService.getSafetyIncidentsByProject,
      ).not.toHaveBeenCalled();
    });

    it("passes type, status, and severity filters to service", async () => {
      currentTenantId = mockTenantId;
      const mockList = [{ id: mockIncidentId, ...validCreatePayload }];
      vi.mocked(
        SafetyIncidentService.getSafetyIncidentsByProject,
      ).mockResolvedValueOnce({
        data: mockList as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/safety-incidents/projects/${mockProjectId}?type=near_miss&status=reported&severity=low`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockList);
      expect(
        SafetyIncidentService.getSafetyIncidentsByProject,
      ).toHaveBeenCalledWith(mockProjectId, mockTenantId, {
        type: "near_miss",
        status: "reported",
        severity: "low",
      });
    });
  });

  // 3. GET /safety-incidents/:id
  describe("GET /safety-incidents/:id", () => {
    it("rejects invalid id (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: "/safety-incidents/not-a-uuid",
      });

      expect(res.statusCode).toBe(400);
      expect(
        SafetyIncidentService.getSafetyIncidentById,
      ).not.toHaveBeenCalled();
    });

    it("returns 404 when incident not found", async () => {
      currentTenantId = mockTenantId;
      vi.mocked(
        SafetyIncidentService.getSafetyIncidentById,
      ).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/safety-incidents/${mockIncidentId}`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("returns incident when found", async () => {
      currentTenantId = mockTenantId;
      const mockIncident = { id: mockIncidentId, ...validCreatePayload };
      vi.mocked(
        SafetyIncidentService.getSafetyIncidentById,
      ).mockResolvedValueOnce({
        data: mockIncident as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/safety-incidents/${mockIncidentId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockIncident);
    });
  });

  // 4. POST /safety-incidents
  describe("POST /safety-incidents", () => {
    it("rejects unauthenticated user (401 UNAUTHORIZED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = undefined;

      const res = await app.inject({
        method: "POST",
        url: "/safety-incidents",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(401);
      expect(SafetyIncidentService.createSafetyIncident).not.toHaveBeenCalled();
    });

    it("rejects Viewer role (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "POST",
        url: "/safety-incidents",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(403);
      expect(SafetyIncidentService.createSafetyIncident).not.toHaveBeenCalled();
    });

    it("creates incident for authorized Member (201 CREATED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const mockCreated = { id: mockIncidentId, ...validCreatePayload };
      vi.mocked(
        SafetyIncidentService.createSafetyIncident,
      ).mockResolvedValueOnce({
        data: mockCreated as any,
      });

      const res = await app.inject({
        method: "POST",
        url: "/safety-incidents",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data).toEqual(mockCreated);
      expect(SafetyIncidentService.createSafetyIncident).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: mockProjectId,
          tenantId: mockTenantId,
          userId: mockUserId,
          title: "Tripping Hazard",
        }),
      );
    });
  });

  // 5. PATCH /safety-incidents/:id
  describe("PATCH /safety-incidents/:id", () => {
    it("updates safety incident successfully", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const mockUpdated = { id: mockIncidentId, status: "investigating" };
      vi.mocked(
        SafetyIncidentService.updateSafetyIncident,
      ).mockResolvedValueOnce({
        data: mockUpdated as any,
      });

      const res = await app.inject({
        method: "PATCH",
        url: `/safety-incidents/${mockIncidentId}`,
        payload: { status: "investigating" },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockUpdated);
      expect(SafetyIncidentService.updateSafetyIncident).toHaveBeenCalledWith(
        mockIncidentId,
        mockTenantId,
        { status: "investigating" },
      );
    });
  });

  // 6. POST /safety-incidents/:id/investigate
  describe("POST /safety-incidents/:id/investigate", () => {
    it("marks incident as investigating", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const mockInvestigating = { id: mockIncidentId, status: "investigating" };
      vi.mocked(
        SafetyIncidentService.investigateSafetyIncident,
      ).mockResolvedValueOnce({
        data: mockInvestigating as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/safety-incidents/${mockIncidentId}/investigate`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockInvestigating);
    });
  });

  // 7. POST /safety-incidents/:id/resolve
  describe("POST /safety-incidents/:id/resolve", () => {
    it("resolves incident with rootCause and correctiveAction", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const mockResolved = { id: mockIncidentId, status: "resolved" };
      vi.mocked(
        SafetyIncidentService.resolveSafetyIncident,
      ).mockResolvedValueOnce({
        data: mockResolved as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/safety-incidents/${mockIncidentId}/resolve`,
        payload: {
          rootCause: "Loose cables",
          correctiveAction: "Installed cable covers",
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockResolved);
      expect(SafetyIncidentService.resolveSafetyIncident).toHaveBeenCalledWith(
        mockIncidentId,
        mockTenantId,
        {
          rootCause: "Loose cables",
          correctiveAction: "Installed cable covers",
        },
      );
    });
  });

  // 8. DELETE /safety-incidents/:id (soft delete)
  describe("DELETE /safety-incidents/:id", () => {
    it("rejects Member role (403 FORBIDDEN, requires Owner, Admin, Manager)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "DELETE",
        url: `/safety-incidents/${mockIncidentId}`,
      });

      expect(res.statusCode).toBe(403);
      expect(SafetyIncidentService.deleteSafetyIncident).not.toHaveBeenCalled();
    });

    it("soft-deletes incident for Admin/Owner (204 NO_CONTENT)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      vi.mocked(
        SafetyIncidentService.deleteSafetyIncident,
      ).mockResolvedValueOnce({
        data: true,
      } as any);

      const res = await app.inject({
        method: "DELETE",
        url: `/safety-incidents/${mockIncidentId}`,
      });

      expect(res.statusCode).toBe(204);
      expect(SafetyIncidentService.deleteSafetyIncident).toHaveBeenCalledWith(
        mockIncidentId,
        mockTenantId,
      );
    });
  });
});
