/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { bimRoutes } from "@/modules/bim/routes/bim.routes.js";
import * as BimService from "@/modules/bim/services/bim.service.js";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    subscription: {
      findUnique: vi.fn().mockResolvedValue({
        planTier: "PROFESSIONAL",
        status: "ACTIVE",
      }),
    },
    planEntitlement: {
      findMany: vi.fn().mockResolvedValue([
        {
          planTier: "PROFESSIONAL",
          featureKey: "bim_viewer",
          isEnabled: true,
          limitValue: 10,
        },
      ]),
    },
  },
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/modules/bim/services/bim.service.js", () => ({
  getProjectBimModels: vi.fn(),
  getBimModelById: vi.fn(),
  createBimModel: vi.fn(),
  updateBimModel: vi.fn(),
  deleteBimModel: vi.fn(),
  createBimClash: vi.fn(),
  updateBimClash: vi.fn(),
  deleteBimClash: vi.fn(),
}));

describe("BIM Routes (Point 1 - Fastify Route Prefix & Tenant Scoping)", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";
  const mockModelId = "44444444-4444-4444-4444-444444444444";

  let app: any;
  let currentRole: Role | undefined;

  beforeEach(async () => {
    vi.clearAllMocks();
    currentRole = Role.Admin;

    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.decorateRequest("userRole", undefined);
    app.decorateRequest("userPermissions", undefined);
    app.decorate(
      "requireIdempotency",
      vi.fn(async () => {}),
    );

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = mockTenantId;
      req.userId = mockUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    // Mount exactly as registered in routes/v1/index.ts
    await app.register(bimRoutes, { prefix: "/bim" });
    await app.ready();
  });

  describe("GET /bim/projects/:projectId/bim-models", () => {
    it("returns list of models scoped by projectId and tenantId with pagination", async () => {
      const mockModels = [
        {
          id: mockModelId,
          name: "Building A",
          fileUrl: "https://example.com/a.ifc",
          version: 1,
        },
      ];
      vi.mocked(BimService.getProjectBimModels).mockResolvedValueOnce({
        data: mockModels as any,
        pagination: {
          page: 1,
          limit: 20,
          total: 1,
          totalPages: 1,
        },
      });

      const response = await app.inject({
        method: "GET",
        url: `/bim/projects/${mockProjectId}/bim-models`,
      });

      expect(response.statusCode).toBe(200);
      const json = response.json();
      expect(json.success).toBe(true);
      expect(json.data).toEqual(mockModels);
      expect(json.pagination).toBeDefined();
      expect(BimService.getProjectBimModels).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        { page: 1, limit: 20 },
      );
    });

    it("passes custom pagination query params", async () => {
      vi.mocked(BimService.getProjectBimModels).mockResolvedValueOnce({
        data: [],
        pagination: {
          page: 2,
          limit: 10,
          total: 0,
          totalPages: 0,
        },
      });

      const response = await app.inject({
        method: "GET",
        url: `/bim/projects/${mockProjectId}/bim-models?page=2&limit=10`,
      });

      expect(response.statusCode).toBe(200);
      expect(BimService.getProjectBimModels).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        { page: 2, limit: 10 },
      );
    });

    it("rejects with 403 UPGRADE_REQUIRED when tenant subscription does not include bim_viewer", async () => {
      vi.mocked(cacheService.get).mockResolvedValueOnce(null);
      vi.mocked(prisma.subscription.findUnique).mockResolvedValueOnce({
        planTier: "STARTER",
        status: "ACTIVE",
      } as any);
      vi.mocked(prisma.planEntitlement.findMany).mockResolvedValueOnce([
        {
          planTier: "STARTER",
          featureKey: "bim_viewer",
          isEnabled: false,
          limitValue: 0,
        },
      ] as any);

      const response = await app.inject({
        method: "GET",
        url: `/bim/projects/${mockProjectId}/bim-models`,
      });

      expect(response.statusCode).toBe(403);
      const json = response.json();
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("UPGRADE_REQUIRED");
      expect(json.error.message).toContain(
        'Feature "bim_viewer" is not enabled on your current subscription plan',
      );
    });
  });

  describe("GET /bim/bim-models/:id", () => {
    it("returns model details when found", async () => {
      const mockModel = {
        id: mockModelId,
        name: "Building A",
        clashes: [],
      };
      vi.mocked(BimService.getBimModelById).mockResolvedValueOnce({
        data: mockModel as any,
      });

      const response = await app.inject({
        method: "GET",
        url: `/bim/bim-models/${mockModelId}`,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: mockModel });
      expect(BimService.getBimModelById).toHaveBeenCalledWith(
        mockModelId,
        mockTenantId,
      );
    });

    it("returns 404 when model is not found", async () => {
      vi.mocked(BimService.getBimModelById).mockResolvedValueOnce({
        error: "NOT_FOUND",
      });

      const response = await app.inject({
        method: "GET",
        url: `/bim/bim-models/${mockModelId}`,
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().success).toBe(false);
      expect(BimService.getBimModelById).toHaveBeenCalledWith(
        mockModelId,
        mockTenantId,
      );
    });
  });

  describe("POST /bim/projects/:projectId/bim-models", () => {
    it("creates bim model for valid input", async () => {
      const payload = {
        name: "Building B",
        fileUrl: "https://example.com/b.ifc",
        version: 1,
      };
      const createdModel = { id: "new-model-id", ...payload };
      vi.mocked(BimService.createBimModel).mockResolvedValueOnce({
        data: createdModel as any,
      });

      const response = await app.inject({
        method: "POST",
        url: `/bim/projects/${mockProjectId}/bim-models`,
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ success: true, data: createdModel });
      expect(app.requireIdempotency).toHaveBeenCalled();
      expect(BimService.createBimModel).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        mockUserId,
        payload,
      );
    });

    it("creates bim model with optional description", async () => {
      const payload = {
        name: "Building C",
        description: "Structural model for wing C",
        fileUrl: "https://example.com/c.ifc",
        version: 2,
      };
      const createdModel = { id: "new-model-id-2", ...payload };
      vi.mocked(BimService.createBimModel).mockResolvedValueOnce({
        data: createdModel as any,
      });

      const response = await app.inject({
        method: "POST",
        url: `/bim/projects/${mockProjectId}/bim-models`,
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ success: true, data: createdModel });
      expect(BimService.createBimModel).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
        mockUserId,
        payload,
      );
    });

    it("rejects with 400 when payload fails schema validation", async () => {
      const response = await app.inject({
        method: "POST",
        url: `/bim/projects/${mockProjectId}/bim-models`,
        payload: {
          name: "",
          fileUrl: "invalid-url",
        },
      });

      expect(response.statusCode).toBe(400);
      const json = response.json();
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("VALIDATION_ERROR");
      expect(BimService.createBimModel).not.toHaveBeenCalled();
    });
  });

  describe("POST /bim/bim-models/:id/clashes", () => {
    it("creates bim clash with specified priority", async () => {
      const payload = {
        title: "Duct vs Beam",
        description: "Clash detected at elevation +12ft",
        priority: "high" as const,
        status: "open" as const,
        x: 10,
        y: 20,
        z: 30,
      };
      const createdClash = {
        id: "33333333-3333-3333-3333-333333333333",
        ...payload,
      };
      vi.mocked(BimService.createBimClash).mockResolvedValueOnce({
        data: createdClash as any,
      });

      const response = await app.inject({
        method: "POST",
        url: `/bim/bim-models/${mockModelId}/clashes`,
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ success: true, data: createdClash });
      expect(app.requireIdempotency).toHaveBeenCalled();
      expect(BimService.createBimClash).toHaveBeenCalledWith(
        mockModelId,
        mockTenantId,
        mockUserId,
        payload,
      );
    });

    it("defaults priority to medium when not provided in payload", async () => {
      const payload = {
        title: "Pipe vs Conduit",
        status: "open" as const,
      };
      const expectedWithDefault = {
        ...payload,
        priority: "medium",
      };
      const createdClash = {
        id: "clash-default-id",
        ...expectedWithDefault,
      };
      vi.mocked(BimService.createBimClash).mockResolvedValueOnce({
        data: createdClash as any,
      });

      const response = await app.inject({
        method: "POST",
        url: `/bim/bim-models/${mockModelId}/clashes`,
        payload,
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({ success: true, data: createdClash });
      expect(BimService.createBimClash).toHaveBeenCalledWith(
        mockModelId,
        mockTenantId,
        mockUserId,
        expectedWithDefault,
      );
    });

    it("rejects with 400 when clash priority is invalid", async () => {
      const response = await app.inject({
        method: "POST",
        url: `/bim/bim-models/${mockModelId}/clashes`,
        payload: {
          title: "Invalid priority clash",
          priority: "urgent",
        },
      });

      expect(response.statusCode).toBe(400);
      const json = response.json();
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("VALIDATION_ERROR");
      expect(BimService.createBimClash).not.toHaveBeenCalled();
    });

    it("rejects with 400 when clash payload fails schema validation", async () => {
      const response = await app.inject({
        method: "POST",
        url: `/bim/bim-models/${mockModelId}/clashes`,
        payload: {
          title: "",
        },
      });

      expect(response.statusCode).toBe(400);
      const json = response.json();
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("VALIDATION_ERROR");
      expect(BimService.createBimClash).not.toHaveBeenCalled();
    });

    it("returns 404 when target model is not found in tenant", async () => {
      const payload = {
        title: "Duct vs Beam",
        description: "Clash detected at elevation +12ft",
        status: "open" as const,
        x: 10,
        y: 20,
        z: 30,
      };
      vi.mocked(BimService.createBimClash).mockResolvedValueOnce({
        error: "NOT_FOUND",
      } as any);

      const response = await app.inject({
        method: "POST",
        url: `/bim/bim-models/${mockModelId}/clashes`,
        payload,
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().success).toBe(false);
      expect(BimService.createBimClash).toHaveBeenCalledWith(
        mockModelId,
        mockTenantId,
        mockUserId,
        {
          ...payload,
          priority: "medium",
        },
      );
    });
  });

  describe("PATCH /bim/bim-models/:id", () => {
    it("updates bim model when found", async () => {
      const payload = { name: "Updated Building A" };
      const updatedModel = { id: mockModelId, name: "Updated Building A" };
      vi.mocked(BimService.updateBimModel).mockResolvedValueOnce({
        data: updatedModel as any,
      });

      const response = await app.inject({
        method: "PATCH",
        url: `/bim/bim-models/${mockModelId}`,
        payload,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: updatedModel });
      expect(BimService.updateBimModel).toHaveBeenCalledWith(
        mockModelId,
        mockTenantId,
        mockUserId,
        payload,
      );
    });

    it("returns 404 when bim model is not found", async () => {
      vi.mocked(BimService.updateBimModel).mockResolvedValueOnce({
        error: "NOT_FOUND",
      });

      const response = await app.inject({
        method: "PATCH",
        url: `/bim/bim-models/${mockModelId}`,
        payload: { name: "Non-existent" },
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().success).toBe(false);
    });
  });

  describe("DELETE /bim/bim-models/:id", () => {
    it("soft deletes bim model when found", async () => {
      vi.mocked(BimService.deleteBimModel).mockResolvedValueOnce({
        data: true as any,
      });

      const response = await app.inject({
        method: "DELETE",
        url: `/bim/bim-models/${mockModelId}`,
      });

      expect(response.statusCode).toBe(204);
      expect(BimService.deleteBimModel).toHaveBeenCalledWith(
        mockModelId,
        mockTenantId,
        mockUserId,
      );
    });

    it("returns 404 when bim model is not found", async () => {
      vi.mocked(BimService.deleteBimModel).mockResolvedValueOnce({
        error: "NOT_FOUND",
      });

      const response = await app.inject({
        method: "DELETE",
        url: `/bim/bim-models/${mockModelId}`,
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().success).toBe(false);
    });
  });

  describe("PATCH /bim/bim-models/:id/clashes/:clashId", () => {
    const mockClashId = "55555555-5555-5555-5555-555555555555";

    it("updates bim clash when found", async () => {
      const payload = { status: "resolved" as const };
      const updatedClash = { id: mockClashId, status: "resolved" };
      vi.mocked(BimService.updateBimClash).mockResolvedValueOnce({
        data: updatedClash as any,
      });

      const response = await app.inject({
        method: "PATCH",
        url: `/bim/bim-models/${mockModelId}/clashes/${mockClashId}`,
        payload,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ success: true, data: updatedClash });
      expect(BimService.updateBimClash).toHaveBeenCalledWith(
        mockModelId,
        mockClashId,
        mockTenantId,
        mockUserId,
        payload,
      );
    });

    it("returns 404 when clash or model is not found", async () => {
      vi.mocked(BimService.updateBimClash).mockResolvedValueOnce({
        error: "NOT_FOUND",
      });

      const response = await app.inject({
        method: "PATCH",
        url: `/bim/bim-models/${mockModelId}/clashes/${mockClashId}`,
        payload: { status: "ignored" as const },
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().success).toBe(false);
    });
  });

  describe("DELETE /bim/bim-models/:id/clashes/:clashId", () => {
    const mockClashId = "55555555-5555-5555-5555-555555555555";

    it("soft deletes bim clash when found", async () => {
      vi.mocked(BimService.deleteBimClash).mockResolvedValueOnce({
        data: true as any,
      });

      const response = await app.inject({
        method: "DELETE",
        url: `/bim/bim-models/${mockModelId}/clashes/${mockClashId}`,
      });

      expect(response.statusCode).toBe(204);
      expect(BimService.deleteBimClash).toHaveBeenCalledWith(
        mockModelId,
        mockClashId,
        mockTenantId,
        mockUserId,
      );
    });

    it("returns 404 when clash or model is not found", async () => {
      vi.mocked(BimService.deleteBimClash).mockResolvedValueOnce({
        error: "NOT_FOUND",
      });

      const response = await app.inject({
        method: "DELETE",
        url: `/bim/bim-models/${mockModelId}/clashes/${mockClashId}`,
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().success).toBe(false);
    });
  });
});
