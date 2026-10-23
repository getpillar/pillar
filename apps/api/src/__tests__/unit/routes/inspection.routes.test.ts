/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { inspectionRoutes } from "@/modules/field-ops/routes/inspection.routes.js";
import * as InspectionService from "@/modules/field-ops/services/inspection.service.js";

// Mock InspectionService
vi.mock("@/modules/field-ops/services/inspection.service.js", () => ({
  getInspections: vi.fn(),
  getInspectionById: vi.fn(),
  createInspection: vi.fn(),
  updateInspection: vi.fn(),
  getInspectionTemplates: vi.fn(),
  createInspectionFromTemplate: vi.fn(),
  completeInspection: vi.fn(),
  getProjectCOReadiness: vi.fn(),
  getThirdPartyInspectorSummary: vi.fn(),
  requestReinspection: vi.fn(),
  deleteInspection: vi.fn(),
}));

describe("Inspection Routes — Tenant Guard, Auth, OpenAPI Schemas & Operations", () => {
  let app: any;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;

  const mockTenantId = "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d";
  const mockUserId = "f1e2d3c4-b5a6-9876-5432-1a2b3c4d5e6f";
  const mockProjectId = "11111111-2222-3333-4444-555555555555";
  const mockInspectionId = "33333333-4444-5555-6666-777777777777";

  const validCreatePayload = {
    projectId: mockProjectId,
    inspectionType: "structural",
    title: "Foundation Pre-Pour Inspection",
    scheduledDate: "2026-03-15T09:00:00.000Z",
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

    await app.register(inspectionRoutes, { prefix: "/inspections" });
    await app.ready();
  });

  // 1. GET /projects/:projectId
  describe("GET /inspections/projects/:projectId", () => {
    it("rejects request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;

      const res = await app.inject({
        method: "GET",
        url: `/inspections/projects/${mockProjectId}`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
      expect(InspectionService.getInspections).not.toHaveBeenCalled();
    });

    it("rejects invalid projectId (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: "/inspections/projects/not-a-uuid",
      });

      expect(res.statusCode).toBe(400);
      expect(InspectionService.getInspections).not.toHaveBeenCalled();
    });

    it("returns inspections for project", async () => {
      currentTenantId = mockTenantId;
      const mockList = [{ id: mockInspectionId, ...validCreatePayload }];
      vi.mocked(InspectionService.getInspections).mockResolvedValueOnce({
        data: mockList as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/inspections/projects/${mockProjectId}?status=scheduled&type=structural`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockList);
      expect(InspectionService.getInspections).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        { status: "scheduled", type: "structural" },
      );
    });
  });

  // 2. GET /:id
  describe("GET /inspections/:id", () => {
    it("rejects invalid id (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: "/inspections/not-a-uuid",
      });

      expect(res.statusCode).toBe(400);
      expect(InspectionService.getInspectionById).not.toHaveBeenCalled();
    });

    it("returns 404 when inspection not found", async () => {
      currentTenantId = mockTenantId;
      vi.mocked(InspectionService.getInspectionById).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/inspections/${mockInspectionId}`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("returns inspection when found", async () => {
      currentTenantId = mockTenantId;
      const mockInspection = { id: mockInspectionId, ...validCreatePayload };
      vi.mocked(InspectionService.getInspectionById).mockResolvedValueOnce({
        data: mockInspection as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/inspections/${mockInspectionId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockInspection);
    });
  });

  // 3. POST /
  describe("POST /inspections", () => {
    it("rejects unauthenticated user (401 UNAUTHORIZED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = undefined;

      const res = await app.inject({
        method: "POST",
        url: "/inspections",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(401);
      expect(InspectionService.createInspection).not.toHaveBeenCalled();
    });

    it("rejects Viewer role (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "POST",
        url: "/inspections",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(403);
      expect(InspectionService.createInspection).not.toHaveBeenCalled();
    });

    it("creates inspection for authorized Member (201 CREATED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const mockCreated = { id: mockInspectionId, ...validCreatePayload };
      vi.mocked(InspectionService.createInspection).mockResolvedValueOnce({
        data: mockCreated as any,
      });

      const res = await app.inject({
        method: "POST",
        url: "/inspections",
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data).toEqual(mockCreated);
      expect(InspectionService.createInspection).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: mockProjectId,
          tenantId: mockTenantId,
          userId: mockUserId,
          inspectionType: "structural",
        }),
      );
    });
  });

  // 4. PATCH /:id
  describe("PATCH /inspections/:id", () => {
    it("rejects Viewer role (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "PATCH",
        url: `/inspections/${mockInspectionId}`,
        payload: { title: "Updated Title" },
      });

      expect(res.statusCode).toBe(403);
      expect(InspectionService.updateInspection).not.toHaveBeenCalled();
    });

    it("returns 404 when inspection not found", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      vi.mocked(InspectionService.updateInspection).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "PATCH",
        url: `/inspections/${mockInspectionId}`,
        payload: { title: "Updated Title" },
      });

      expect(res.statusCode).toBe(404);
    });

    it("updates inspection successfully", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const mockUpdated = { id: mockInspectionId, title: "Updated Title" };
      vi.mocked(InspectionService.updateInspection).mockResolvedValueOnce({
        data: mockUpdated as any,
      });

      const res = await app.inject({
        method: "PATCH",
        url: `/inspections/${mockInspectionId}`,
        payload: { title: "Updated Title" },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockUpdated);
      expect(InspectionService.updateInspection).toHaveBeenCalledWith(
        mockInspectionId,
        mockTenantId,
        { title: "Updated Title" },
      );
    });
  });

  // 5. GET /templates
  describe("GET /inspections/templates", () => {
    it("returns inspection templates", async () => {
      currentTenantId = mockTenantId;

      const mockTemplates = [{ id: "tmpl-1", name: "Structural Checklist" }];
      vi.mocked(InspectionService.getInspectionTemplates).mockResolvedValueOnce(
        {
          data: mockTemplates as any,
        },
      );

      const res = await app.inject({
        method: "GET",
        url: "/inspections/templates",
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockTemplates);
    });
  });

  // 6. POST /from-template
  describe("POST /inspections/from-template", () => {
    it("returns 404 when template not found", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      vi.mocked(
        InspectionService.createInspectionFromTemplate,
      ).mockResolvedValueOnce({
        error: "TEMPLATE_NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: "/inspections/from-template",
        payload: {
          projectId: mockProjectId,
          templateId: "nonexistent",
          scheduledDate: "2026-03-20T10:00:00.000Z",
        },
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("creates inspection from template successfully", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const mockCreated = {
        id: mockInspectionId,
        projectId: mockProjectId,
        title: "From Template",
      };
      vi.mocked(
        InspectionService.createInspectionFromTemplate,
      ).mockResolvedValueOnce({
        data: mockCreated as any,
      });

      const res = await app.inject({
        method: "POST",
        url: "/inspections/from-template",
        payload: {
          projectId: mockProjectId,
          templateId: "tmpl-1",
          scheduledDate: "2026-03-20T10:00:00.000Z",
        },
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data).toEqual(mockCreated);
    });
  });

  // 7. POST /:id/complete
  describe("POST /inspections/:id/complete", () => {
    it("returns 400 when photo evidence is required", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      vi.mocked(InspectionService.completeInspection).mockResolvedValueOnce({
        error: "PHOTOS_REQUIRED",
        message: "Photo evidence is required for passing inspection",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/inspections/${mockInspectionId}/complete`,
        payload: { result: "pass", requirePhotoEvidence: true },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("PHOTOS_REQUIRED");
    });

    it("completes inspection successfully", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const mockCompleted = {
        id: mockInspectionId,
        result: "pass",
        status: "passed",
      };
      vi.mocked(InspectionService.completeInspection).mockResolvedValueOnce({
        data: mockCompleted as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/inspections/${mockInspectionId}/complete`,
        payload: { result: "pass" },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockCompleted);
    });
  });

  // 8. GET /projects/:projectId/co-readiness
  describe("GET /inspections/projects/:projectId/co-readiness", () => {
    it("returns certificate of occupancy readiness", async () => {
      currentTenantId = mockTenantId;

      const mockReadiness = { score: 85, readyForCO: false };
      vi.mocked(InspectionService.getProjectCOReadiness).mockResolvedValueOnce({
        data: mockReadiness as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/inspections/projects/${mockProjectId}/co-readiness`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockReadiness);
      expect(InspectionService.getProjectCOReadiness).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
      );
    });
  });

  // 9. GET /projects/:projectId/external-inspectors
  describe("GET /inspections/projects/:projectId/external-inspectors", () => {
    it("returns third-party inspector summary", async () => {
      currentTenantId = mockTenantId;

      const mockSummary = [
        { inspectorCompany: "Acme Testing", totalInspections: 5 },
      ];
      vi.mocked(
        InspectionService.getThirdPartyInspectorSummary,
      ).mockResolvedValueOnce({
        data: mockSummary as any,
      });

      const res = await app.inject({
        method: "GET",
        url: `/inspections/projects/${mockProjectId}/external-inspectors`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockSummary);
      expect(
        InspectionService.getThirdPartyInspectorSummary,
      ).toHaveBeenCalledWith(mockProjectId, mockTenantId);
    });
  });

  // 10. POST /:id/reinspection
  describe("POST /inspections/:id/reinspection", () => {
    it("returns 404 when inspection not found", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      vi.mocked(InspectionService.requestReinspection).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/inspections/${mockInspectionId}/reinspection`,
        payload: { scheduledDate: "2026-03-25T14:00:00.000Z" },
      });

      expect(res.statusCode).toBe(404);
    });

    it("returns 400 when inspection not in failed or reinspection state", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      vi.mocked(InspectionService.requestReinspection).mockResolvedValueOnce({
        error: "INVALID_STATE",
      } as any);

      const res = await app.inject({
        method: "POST",
        url: `/inspections/${mockInspectionId}/reinspection`,
        payload: { scheduledDate: "2026-03-25T14:00:00.000Z" },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("INVALID_STATE");
    });

    it("requests reinspection successfully", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const mockReinspection = { id: mockInspectionId, status: "scheduled" };
      vi.mocked(InspectionService.requestReinspection).mockResolvedValueOnce({
        data: mockReinspection as any,
      });

      const res = await app.inject({
        method: "POST",
        url: `/inspections/${mockInspectionId}/reinspection`,
        payload: {
          scheduledDate: "2026-03-25T14:00:00.000Z",
          notes: "Fixed wiring",
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockReinspection);
      expect(InspectionService.requestReinspection).toHaveBeenCalledWith(
        mockInspectionId,
        mockTenantId,
        mockUserId,
        { scheduledDate: "2026-03-25T14:00:00.000Z", notes: "Fixed wiring" },
      );
    });
  });

  // 11. DELETE /:id
  describe("DELETE /inspections/:id", () => {
    it("rejects Member role (403 FORBIDDEN, requires Owner, Admin)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "DELETE",
        url: `/inspections/${mockInspectionId}`,
      });

      expect(res.statusCode).toBe(403);
      expect(InspectionService.deleteInspection).not.toHaveBeenCalled();
    });

    it("returns 404 when inspection not found", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      vi.mocked(InspectionService.deleteInspection).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const res = await app.inject({
        method: "DELETE",
        url: `/inspections/${mockInspectionId}`,
      });

      expect(res.statusCode).toBe(404);
    });

    it("deletes inspection for Admin role (204 NO_CONTENT)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      vi.mocked(InspectionService.deleteInspection).mockResolvedValueOnce({
        data: true,
      } as any);

      const res = await app.inject({
        method: "DELETE",
        url: `/inspections/${mockInspectionId}`,
      });

      expect(res.statusCode).toBe(204);
      expect(InspectionService.deleteInspection).toHaveBeenCalledWith(
        mockInspectionId,
        mockTenantId,
      );
    });
  });
});
