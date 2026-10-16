/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { blueprintRoutes } from "@/modules/documents/routes/blueprint.routes.js";
import * as BlueprintService from "@/modules/documents/services/blueprint.service.js";

vi.mock("@/modules/documents/services/blueprint.service.js", () => ({
  getApprovedBlueprints: vi.fn(),
  getBlueprintPins: vi.fn(),
  createBlueprintPin: vi.fn(),
  updateBlueprintPin: vi.fn(),
  deleteBlueprintPin: vi.fn(),
}));

describe("Blueprint Routes Suite", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";
  const mockDocVersionId = "44444444-4444-4444-4444-444444444444";
  const mockPinId = "55555555-5555-5555-5555-555555555555";

  let app: any;
  let currentRole: Role | undefined;
  let lastReq: any;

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

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = mockTenantId;
      req.userId = mockUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
      lastReq = req;
      vi.spyOn(req.log, "info");
    });

    await app.register(blueprintRoutes, { prefix: "/blueprints" });
    await app.ready();
  });

  describe("GET /blueprints/projects/:projectId", () => {
    it("returns approved blueprints for project", async () => {
      vi.mocked(BlueprintService.getApprovedBlueprints).mockResolvedValueOnce({
        data: [{ id: "ver-1", fileName: "drawing.pdf" } as any],
      });

      const res = await app.inject({
        method: "GET",
        url: `/blueprints/projects/${mockProjectId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(BlueprintService.getApprovedBlueprints).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
      );
    });

    it("returns 400 when projectId is invalid UUID", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/blueprints/projects/invalid-id",
      });

      expect(res.statusCode).toBe(400);
      expect(BlueprintService.getApprovedBlueprints).not.toHaveBeenCalled();
    });
  });

  describe("GET /blueprints/pins/:documentVersionId", () => {
    it("returns pins for document version", async () => {
      vi.mocked(BlueprintService.getBlueprintPins).mockResolvedValueOnce({
        data: [{ id: mockPinId, label: "Pin A" } as any],
      });

      const res = await app.inject({
        method: "GET",
        url: `/blueprints/pins/${mockDocVersionId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(BlueprintService.getBlueprintPins).toHaveBeenCalledWith(
        mockDocVersionId,
        mockTenantId,
      );
    });
  });

  describe("POST /blueprints/pins", () => {
    it("creates a pin and logs audit event", async () => {
      vi.mocked(BlueprintService.createBlueprintPin).mockResolvedValueOnce({
        data: { id: mockPinId } as any,
      });

      const res = await app.inject({
        method: "POST",
        url: "/blueprints/pins",
        payload: {
          documentVersionId: mockDocVersionId,
          pageNumber: 1,
          xPercent: 12.5,
          yPercent: 30.5,
          label: "Door 101",
        },
      });

      expect(res.statusCode).toBe(201);
      expect(BlueprintService.createBlueprintPin).toHaveBeenCalledWith({
        documentVersionId: mockDocVersionId,
        pageNumber: 1,
        xPercent: 12.5,
        yPercent: 30.5,
        label: "Door 101",
        tenantId: mockTenantId,
        userId: mockUserId,
      });
      expect(lastReq.log.info).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: mockTenantId,
          userId: mockUserId,
          pinId: mockPinId,
          documentVersionId: mockDocVersionId,
        }),
        "[Blueprints] Blueprint pin created",
      );
    });
  });

  describe("PATCH /blueprints/pins/:id (DOC-5)", () => {
    it("successfully updates pin and logs audit message", async () => {
      vi.mocked(BlueprintService.updateBlueprintPin).mockResolvedValueOnce({
        data: { id: mockPinId, label: "Renamed Pin" } as any,
      });

      const res = await app.inject({
        method: "PATCH",
        url: `/blueprints/pins/${mockPinId}`,
        payload: {
          label: "Renamed Pin",
        },
      });

      expect(res.statusCode).toBe(200);
      expect(BlueprintService.updateBlueprintPin).toHaveBeenCalledWith(
        mockPinId,
        mockTenantId,
        { label: "Renamed Pin" },
      );
      expect(lastReq.log.info).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: mockTenantId,
          userId: mockUserId,
          pinId: mockPinId,
        }),
        "[Blueprints] Blueprint pin updated",
      );
    });

    it("returns 404 when pin is not found", async () => {
      vi.mocked(BlueprintService.updateBlueprintPin).mockResolvedValueOnce({
        error: "NOT_FOUND",
      });

      const res = await app.inject({
        method: "PATCH",
        url: `/blueprints/pins/${mockPinId}`,
        payload: {
          label: "Renamed Pin",
        },
      });

      expect(res.statusCode).toBe(404);
      const body = res.json();
      expect(body.error?.code).toBe("NOT_FOUND");
    });

    it("returns 400 when pin id is invalid UUID", async () => {
      const res = await app.inject({
        method: "PATCH",
        url: "/blueprints/pins/invalid-id",
        payload: {
          label: "Renamed Pin",
        },
      });

      expect(res.statusCode).toBe(400);
      expect(BlueprintService.updateBlueprintPin).not.toHaveBeenCalled();
    });
  });

  describe("DELETE /blueprints/pins/:id (DOC-5)", () => {
    it("successfully deletes pin and returns 204", async () => {
      vi.mocked(BlueprintService.deleteBlueprintPin).mockResolvedValueOnce({
        data: true,
      });

      const res = await app.inject({
        method: "DELETE",
        url: `/blueprints/pins/${mockPinId}`,
      });

      expect(res.statusCode).toBe(204);
      expect(BlueprintService.deleteBlueprintPin).toHaveBeenCalledWith(
        mockPinId,
        mockTenantId,
      );
      expect(lastReq.log.info).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: mockTenantId,
          userId: mockUserId,
          pinId: mockPinId,
        }),
        "[Blueprints] Blueprint pin deleted",
      );
    });

    it("returns 404 when pin is not found", async () => {
      vi.mocked(BlueprintService.deleteBlueprintPin).mockResolvedValueOnce({
        error: "NOT_FOUND",
      });

      const res = await app.inject({
        method: "DELETE",
        url: `/blueprints/pins/${mockPinId}`,
      });

      expect(res.statusCode).toBe(404);
      const body = res.json();
      expect(body.error?.code).toBe("NOT_FOUND");
    });

    it("returns 403 when user lacks Owner or Admin role", async () => {
      currentRole = Role.Member;

      const res = await app.inject({
        method: "DELETE",
        url: `/blueprints/pins/${mockPinId}`,
      });

      expect(res.statusCode).toBe(403);
      expect(BlueprintService.deleteBlueprintPin).not.toHaveBeenCalled();
    });
  });
});
