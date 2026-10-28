import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify, { FastifyInstance, FastifyRequest } from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { materialRoutes } from "@/modules/inventory/routes/material.routes.js";
import * as MaterialService from "@/modules/inventory/services/material.service.js";

vi.mock("@/modules/inventory/services/material.service.js", () => ({
  getProjectMaterials: vi.fn().mockResolvedValue({ data: [], pagination: {} }),
  getProjectInventorySummary: vi.fn().mockResolvedValue({ data: {} }),
  getReorderAlerts: vi.fn().mockResolvedValue({ data: [], pagination: {} }),
  getMaterialByQrCode: vi.fn().mockResolvedValue({ data: {} }),
  getMaterialById: vi.fn().mockResolvedValue({ data: {} }),
  createMaterial: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-material-id" } }),
  updateMaterial: vi
    .fn()
    .mockResolvedValue({ data: { id: "mock-material-id" } }),
  deleteMaterial: vi.fn().mockResolvedValue({ data: true }),
  logMaterialTransaction: vi.fn().mockResolvedValue({ data: {} }),
  getMaterialTransactions: vi
    .fn()
    .mockResolvedValue({ data: [], pagination: {} }),
}));

describe("Material Routes — Security, requireUser & Audit Context (Point 2.4 & 2.5)", () => {
  let app: FastifyInstance;
  let currentTenantId: string | undefined;
  let currentUserId: string | undefined;
  let currentRole: Role | undefined;

  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";
  const mockMaterialId = "44444444-4444-4444-4444-444444444444";

  beforeEach(async () => {
    vi.clearAllMocks();
    currentTenantId = undefined;
    currentUserId = undefined;
    currentRole = undefined;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);

    app.addHook("onRequest", async (req: FastifyRequest) => {
      req.tenantId = currentTenantId;
      req.userId = currentUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(materialRoutes, { prefix: "/materials" });
  });

  describe("PATCH /materials/:id (Point 2.4)", () => {
    it("rejects request without user context with 401 UNAUTHORIZED", async () => {
      currentTenantId = mockTenantId;
      currentUserId = undefined;

      const res = await app.inject({
        method: "PATCH",
        url: `/materials/${mockMaterialId}`,
        payload: { storageLocation: "Bay 2" },
      });

      expect(res.statusCode).toBe(401);
      const json = res.json();
      expect(json.error.code).toBe("UNAUTHORIZED");
      expect(MaterialService.updateMaterial).not.toHaveBeenCalled();
    });

    it("passes userId to updateMaterial when authenticated", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Manager;

      const res = await app.inject({
        method: "PATCH",
        url: `/materials/${mockMaterialId}`,
        payload: { storageLocation: "Bay 2" },
      });

      expect(res.statusCode).toBe(200);
      expect(MaterialService.updateMaterial).toHaveBeenCalledWith(
        mockMaterialId,
        mockTenantId,
        { storageLocation: "Bay 2" },
        mockUserId,
      );
    });

    it("rejects malformed UUID params with 400 Bad Request", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;

      const res = await app.inject({
        method: "PATCH",
        url: "/materials/not-a-uuid",
        payload: { storageLocation: "Bay 2" },
      });

      expect(res.statusCode).toBe(400);
      expect(MaterialService.updateMaterial).not.toHaveBeenCalled();
    });
  });

  describe("DELETE /materials/:id (Point 2.4)", () => {
    it("rejects request without user context with 401 UNAUTHORIZED", async () => {
      currentTenantId = mockTenantId;
      currentUserId = undefined;
      currentRole = Role.Admin;

      const res = await app.inject({
        method: "DELETE",
        url: `/materials/${mockMaterialId}`,
      });

      expect(res.statusCode).toBe(401);
      expect(MaterialService.deleteMaterial).not.toHaveBeenCalled();
    });

    it("rejects non-admin/owner roles with 403 FORBIDDEN", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Member;

      const res = await app.inject({
        method: "DELETE",
        url: `/materials/${mockMaterialId}`,
      });

      expect(res.statusCode).toBe(403);
      expect(MaterialService.deleteMaterial).not.toHaveBeenCalled();
    });

    it("passes userId to deleteMaterial when authorized", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;
      currentRole = Role.Admin;

      const res = await app.inject({
        method: "DELETE",
        url: `/materials/${mockMaterialId}`,
      });

      expect(res.statusCode).toBe(204);
      expect(MaterialService.deleteMaterial).toHaveBeenCalledWith(
        mockMaterialId,
        mockTenantId,
        mockUserId,
      );
    });
  });

  describe("POST /materials (Point 2.5)", () => {
    it("creates a material with strongly-typed input and passes createdBy userId", async () => {
      currentTenantId = mockTenantId;
      currentUserId = mockUserId;

      const payload = {
        projectId: mockProjectId,
        sku: "STEEL-400",
        name: "Steel Beam",
        category: "steel",
        unitOfMeasure: "ea",
      };

      const res = await app.inject({
        method: "POST",
        url: "/materials",
        payload,
      });

      expect(res.statusCode).toBe(201);
      expect(MaterialService.createMaterial).toHaveBeenCalledWith({
        ...payload,
        tenantId: mockTenantId,
        createdBy: mockUserId,
      });
    });
  });

  describe("GET /materials/projects/:projectId (Point 2.8)", () => {
    it("accepts valid status enum and category query parameters", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: `/materials/projects/${mockProjectId}?status=in_stock&category=lumber&page=1&limit=25`,
      });

      expect(res.statusCode).toBe(200);
      expect(MaterialService.getProjectMaterials).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        expect.objectContaining({
          status: "in_stock",
          category: "lumber",
          page: 1,
          limit: 25,
        }),
      );
    });

    it("rejects invalid status enum with 400 Bad Request", async () => {
      currentTenantId = mockTenantId;

      const res = await app.inject({
        method: "GET",
        url: `/materials/projects/${mockProjectId}?status=not_a_valid_status`,
      });

      expect(res.statusCode).toBe(400);
      expect(MaterialService.getProjectMaterials).not.toHaveBeenCalled();
    });
  });
});
