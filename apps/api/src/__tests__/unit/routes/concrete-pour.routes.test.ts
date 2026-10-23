/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { concretePourRoutes } from "@/modules/field-ops/routes/concrete-pour.routes.js";
import { concretePourService } from "@/modules/field-ops/services/concrete-pour.service.js";

// Mock concretePourService
vi.mock("@/modules/field-ops/services/concrete-pour.service.js", () => ({
  concretePourService: {
    getPours: vi.fn(),
    getPourById: vi.fn(),
    createPour: vi.fn(),
    updatePour: vi.fn(),
    deletePour: vi.fn(),
  },
}));

// Mock verifyUserProjectAccess
vi.mock("@/plugins/rbac.plugin.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/plugins/rbac.plugin.js")>();
  return {
    ...actual,
    requireProjectAccess: () => async () => {},
    verifyUserProjectAccess: vi.fn().mockResolvedValue(true),
  };
});

describe("Concrete Pour Routes — Tenant, Auth, Project Guard & CRUD", () => {
  let app: any;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;

  const mockTenantId = "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d";
  const mockUserId = "f1e2d3c4-b5a6-9876-5432-1a2b3c4d5e6f";
  const mockProjectId = "11111111-2222-3333-4444-555555555555";
  const mockPourId = "33333333-4444-5555-6666-777777777777";

  const validCreatePayload = {
    ticketNumber: "TK-1001",
    supplier: "Acme Concrete",
    mixDesign: "4000 PSI",
    volume: 50,
    unit: "CY",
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

    await app.register(concretePourRoutes);
    await app.ready();
  });

  describe("GET /projects/:projectId/concrete-pours", () => {
    it("rejects request without tenant context (400 NO_TENANT)", async () => {
      currentTenantId = undefined;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const res = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/concrete-pours`,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("NO_TENANT");
      expect(concretePourService.getPours).not.toHaveBeenCalled();
    });

    it("rejects request with invalid projectId format (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const res = await app.inject({
        method: "GET",
        url: "/projects/not-a-uuid/concrete-pours",
      });

      expect(res.statusCode).toBe(400);
      expect(concretePourService.getPours).not.toHaveBeenCalled();
    });

    it("returns list of concrete pours for project", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const mockPours = [{ id: mockPourId, ...validCreatePayload }];
      vi.mocked(concretePourService.getPours).mockResolvedValueOnce(
        mockPours as any,
      );

      const res = await app.inject({
        method: "GET",
        url: `/projects/${mockProjectId}/concrete-pours?page=1&limit=20`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockPours);
      expect(concretePourService.getPours).toHaveBeenCalledWith(
        mockTenantId,
        mockProjectId,
        { page: 1, limit: 20 },
      );
    });

    it("supports prefixed alias route /concrete-pours/projects/:projectId", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const mockPours = [{ id: mockPourId, ...validCreatePayload }];
      vi.mocked(concretePourService.getPours).mockResolvedValueOnce(
        mockPours as any,
      );

      const res = await app.inject({
        method: "GET",
        url: `/concrete-pours/projects/${mockProjectId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockPours);
    });
  });

  describe("POST /projects/:projectId/concrete-pours", () => {
    it("rejects unauthenticated user (401 UNAUTHORIZED)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = undefined;

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/concrete-pours`,
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(401);
      expect(concretePourService.createPour).not.toHaveBeenCalled();
    });

    it("rejects Viewer role (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/concrete-pours`,
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(403);
      expect(concretePourService.createPour).not.toHaveBeenCalled();
    });

    it("creates concrete pour for authorized Member", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const mockCreated = { id: mockPourId, ...validCreatePayload };
      vi.mocked(concretePourService.createPour).mockResolvedValueOnce(
        mockCreated as any,
      );

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/concrete-pours`,
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(201);
      expect(res.json().data).toEqual(mockCreated);
      expect(concretePourService.createPour).toHaveBeenCalledWith(
        mockTenantId,
        mockProjectId,
        mockUserId,
        expect.objectContaining({ ticketNumber: "TK-1001" }),
      );
    });

    it("returns 400 when service throws volume exceed error", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      vi.mocked(concretePourService.createPour).mockRejectedValueOnce(
        new Error("Cannot exceed estimated budget quantity of 100 CY"),
      );

      const res = await app.inject({
        method: "POST",
        url: `/projects/${mockProjectId}/concrete-pours`,
        payload: validCreatePayload,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.message).toContain(
        "Cannot exceed estimated budget quantity",
      );
    });
  });

  describe("GET /concrete-pours/:id", () => {
    it("rejects request with invalid id format (400 VALIDATION_ERROR)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const res = await app.inject({
        method: "GET",
        url: "/concrete-pours/not-a-uuid",
      });

      expect(res.statusCode).toBe(400);
      expect(concretePourService.getPourById).not.toHaveBeenCalled();
    });

    it("returns 404 when pour does not exist", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      vi.mocked(concretePourService.getPourById).mockResolvedValueOnce(null);

      const res = await app.inject({
        method: "GET",
        url: `/concrete-pours/${mockPourId}`,
      });

      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe("NOT_FOUND");
    });

    it("returns concrete pour by id when found", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const mockPour = {
        id: mockPourId,
        projectId: mockProjectId,
        ...validCreatePayload,
      };
      vi.mocked(concretePourService.getPourById).mockResolvedValueOnce(
        mockPour as any,
      );

      const res = await app.inject({
        method: "GET",
        url: `/concrete-pours/${mockPourId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(mockPour);
      expect(concretePourService.getPourById).toHaveBeenCalledWith(
        mockPourId,
        mockTenantId,
      );
    });
  });

  describe("PATCH /concrete-pours/:id", () => {
    it("rejects Viewer role (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "PATCH",
        url: `/concrete-pours/${mockPourId}`,
        payload: { volume: 60 },
      });

      expect(res.statusCode).toBe(403);
      expect(concretePourService.updatePour).not.toHaveBeenCalled();
    });

    it("returns 404 when updating non-existent pour", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      vi.mocked(concretePourService.getPourById).mockResolvedValueOnce(null);

      const res = await app.inject({
        method: "PATCH",
        url: `/concrete-pours/${mockPourId}`,
        payload: { volume: 60 },
      });

      expect(res.statusCode).toBe(404);
      expect(concretePourService.updatePour).not.toHaveBeenCalled();
    });

    it("updates concrete pour for authorized Member", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const existingPour = {
        id: mockPourId,
        projectId: mockProjectId,
        ...validCreatePayload,
      };
      const updatedPour = { ...existingPour, volume: 60 };

      vi.mocked(concretePourService.getPourById).mockResolvedValueOnce(
        existingPour as any,
      );
      vi.mocked(concretePourService.updatePour).mockResolvedValueOnce(
        updatedPour as any,
      );

      const res = await app.inject({
        method: "PATCH",
        url: `/concrete-pours/${mockPourId}`,
        payload: { volume: 60 },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(updatedPour);
      expect(concretePourService.updatePour).toHaveBeenCalledWith(
        mockPourId,
        mockTenantId,
        { volume: 60 },
      );
    });

    it("supports legacy PUT /concrete-pours/:id route alias", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const existingPour = {
        id: mockPourId,
        projectId: mockProjectId,
        ...validCreatePayload,
      };
      const updatedPour = { ...existingPour, volume: 60 };

      vi.mocked(concretePourService.getPourById).mockResolvedValueOnce(
        existingPour as any,
      );
      vi.mocked(concretePourService.updatePour).mockResolvedValueOnce(
        updatedPour as any,
      );

      const res = await app.inject({
        method: "PUT",
        url: `/concrete-pours/${mockPourId}`,
        payload: { volume: 60 },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data).toEqual(updatedPour);
    });
  });

  describe("DELETE /concrete-pours/:id", () => {
    it("rejects Member role (requires Owner, Admin, Manager) (403 FORBIDDEN)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "DELETE",
        url: `/concrete-pours/${mockPourId}`,
      });

      expect(res.statusCode).toBe(403);
      expect(concretePourService.deletePour).not.toHaveBeenCalled();
    });

    it("returns 404 when deleting non-existent pour", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      vi.mocked(concretePourService.getPourById).mockResolvedValueOnce(null);

      const res = await app.inject({
        method: "DELETE",
        url: `/concrete-pours/${mockPourId}`,
      });

      expect(res.statusCode).toBe(404);
      expect(concretePourService.deletePour).not.toHaveBeenCalled();
    });

    it("soft-deletes concrete pour when user is Manager or Admin (204 NO_CONTENT)", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const existingPour = {
        id: mockPourId,
        projectId: mockProjectId,
        ...validCreatePayload,
      };
      vi.mocked(concretePourService.getPourById).mockResolvedValueOnce(
        existingPour as any,
      );
      vi.mocked(concretePourService.deletePour).mockResolvedValueOnce(
        existingPour as any,
      );

      const res = await app.inject({
        method: "DELETE",
        url: `/concrete-pours/${mockPourId}`,
      });

      expect(res.statusCode).toBe(204);
      expect(concretePourService.deletePour).toHaveBeenCalledWith(
        mockPourId,
        mockTenantId,
      );
    });
  });
});
