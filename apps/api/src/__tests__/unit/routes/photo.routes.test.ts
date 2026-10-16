/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";
import { errorHandler } from "@/plugins/error.plugin.js";
import { photoRoutes } from "@/modules/documents/routes/photo.routes.js";
import * as PhotoService from "@/modules/documents/services/photo.service.js";

vi.mock("@/modules/documents/services/photo.service.js", () => ({
  uploadPhoto: vi.fn(),
  bulkUploadPhotos: vi.fn(),
  getPhotos: vi.fn(),
  getPhotosByDate: vi.fn(),
  getPhotoById: vi.fn(),
  updatePhoto: vi.fn(),
  deletePhoto: vi.fn(),
  getPhotoStats: vi.fn(),
}));

describe("Photo Routes — Bulk Upload Validation (P1-9)", () => {
  const mockTenantId = "11111111-1111-1111-1111-111111111111";
  const mockUserId = "22222222-2222-2222-2222-222222222222";
  const mockProjectId = "33333333-3333-3333-3333-333333333333";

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

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = mockTenantId;
      req.userId = mockUserId;
      req.userRole = currentRole;
      req.userPermissions = [];
    });

    await app.register(photoRoutes, { prefix: "/photos" });
    await app.ready();
  });

  describe("POST /photos/bulk", () => {
    it("rejects when request body is empty or missing", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/photos/bulk",
        payload: {},
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.error?.code).toBe("VALIDATION_ERROR");
      expect(PhotoService.bulkUploadPhotos).not.toHaveBeenCalled();
    });

    it("rejects when projectId is not a valid UUID", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/photos/bulk",
        payload: {
          projectId: "invalid-uuid-format",
          photos: [{ url: "https://storage.pillar.build/photo1.jpg" }],
        },
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.error?.code).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(body.error?.details)).toContain(
        "Invalid project ID",
      );
      expect(PhotoService.bulkUploadPhotos).not.toHaveBeenCalled();
    });

    it("rejects when photos array is empty", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/photos/bulk",
        payload: {
          projectId: mockProjectId,
          photos: [],
        },
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.error?.code).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(body.error?.details)).toContain(
        "Photos array cannot be empty",
      );
      expect(PhotoService.bulkUploadPhotos).not.toHaveBeenCalled();
    });

    it("rejects when photos array exceeds 50 items", async () => {
      const photos = Array.from({ length: 51 }, (_, i) => ({
        url: `https://storage.pillar.build/photo_${i}.jpg`,
      }));

      const res = await app.inject({
        method: "POST",
        url: "/photos/bulk",
        payload: {
          projectId: mockProjectId,
          photos,
        },
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.error?.code).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(body.error?.details)).toContain(
        "Maximum 50 photos per request",
      );
      expect(PhotoService.bulkUploadPhotos).not.toHaveBeenCalled();
    });

    it("rejects when a photo item has an invalid url", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/photos/bulk",
        payload: {
          projectId: mockProjectId,
          photos: [{ url: "not-a-valid-url-scheme" }],
        },
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.error?.code).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(body.error?.details)).toContain(
        "Photo URL must be a valid URL",
      );
      expect(PhotoService.bulkUploadPhotos).not.toHaveBeenCalled();
    });

    it("rejects when a photo item has an invalid category", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/photos/bulk",
        payload: {
          projectId: mockProjectId,
          photos: [
            {
              url: "https://storage.pillar.build/photo.jpg",
              category: "non_existent_category",
            },
          ],
        },
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.error?.code).toBe("VALIDATION_ERROR");
      expect(PhotoService.bulkUploadPhotos).not.toHaveBeenCalled();
    });

    it("rejects when user has insufficient role (e.g. Viewer)", async () => {
      currentRole = Role.Viewer;

      const res = await app.inject({
        method: "POST",
        url: "/photos/bulk",
        payload: {
          projectId: mockProjectId,
          photos: [{ url: "https://storage.pillar.build/photo1.jpg" }],
        },
      });

      expect(res.statusCode).toBe(403);
      expect(PhotoService.bulkUploadPhotos).not.toHaveBeenCalled();
    });

    it("returns 404 when project is not found in tenant", async () => {
      vi.mocked(PhotoService.bulkUploadPhotos).mockResolvedValue({
        error: "NOT_FOUND",
      });

      const res = await app.inject({
        method: "POST",
        url: "/photos/bulk",
        payload: {
          projectId: mockProjectId,
          photos: [{ url: "https://storage.pillar.build/photo1.jpg" }],
        },
      });

      expect(res.statusCode).toBe(404);
      const body = res.json();
      expect(body.error?.message).toContain("Project");
      expect(PhotoService.bulkUploadPhotos).toHaveBeenCalledWith({
        tenantId: mockTenantId,
        userId: mockUserId,
        projectId: mockProjectId,
        photos: [{ url: "https://storage.pillar.build/photo1.jpg" }],
      });
    });

    it("successfully validates and uploads bulk photos", async () => {
      vi.mocked(PhotoService.bulkUploadPhotos).mockResolvedValue({
        data: { count: 3 },
      });

      const validPhotos = [
        {
          url: "https://storage.pillar.build/site1.jpg",
          caption: "Foundation pour complete",
          category: "progress" as const,
        },
        {
          url: "https://storage.pillar.build/site2.jpg",
          caption: "Safety guardrail inspection",
          category: "safety" as const,
        },
        {
          url: "https://storage.pillar.build/site3.jpg",
        },
      ];

      const res = await app.inject({
        method: "POST",
        url: "/photos/bulk",
        payload: {
          projectId: mockProjectId,
          photos: validPhotos,
        },
      });

      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.data.count).toBe(3);
      expect(PhotoService.bulkUploadPhotos).toHaveBeenCalledWith({
        tenantId: mockTenantId,
        userId: mockUserId,
        projectId: mockProjectId,
        photos: validPhotos,
      });
    });
  });

  describe("GET /photos/projects/:projectId/stats (GAP-3)", () => {
    it("successfully returns photo statistics with category breakdown", async () => {
      vi.mocked(PhotoService.getPhotoStats).mockResolvedValue({
        data: {
          total: 12,
          byCategory: [
            { category: "progress", count: 7 },
            { category: "safety", count: 3 },
            { category: "issue", count: 2 },
          ],
        },
      });

      const res = await app.inject({
        method: "GET",
        url: `/photos/projects/${mockProjectId}/stats`,
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.total).toBe(12);
      expect(body.data.byCategory).toEqual([
        { category: "progress", count: 7 },
        { category: "safety", count: 3 },
        { category: "issue", count: 2 },
      ]);
      expect(PhotoService.getPhotoStats).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
      );
    });

    it("returns zero counts and empty byCategory array when project has no photos", async () => {
      vi.mocked(PhotoService.getPhotoStats).mockResolvedValue({
        data: {
          total: 0,
          byCategory: [],
        },
      });

      const res = await app.inject({
        method: "GET",
        url: `/photos/projects/${mockProjectId}/stats`,
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.total).toBe(0);
      expect(body.data.byCategory).toEqual([]);
      expect(PhotoService.getPhotoStats).toHaveBeenCalledWith(
        mockProjectId,
        mockTenantId,
      );
    });

    it("rejects with 400 VALIDATION_ERROR when projectId is not a valid UUID", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/photos/projects/invalid-project-uuid/stats",
      });

      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.error?.code).toBe("VALIDATION_ERROR");
      expect(JSON.stringify(body.error?.details)).toContain(
        "Invalid project ID",
      );
      expect(PhotoService.getPhotoStats).not.toHaveBeenCalled();
    });

    it("strictly isolates queries using authenticated request.tenantId", async () => {
      const alternateTenantId = "99999999-9999-9999-9999-999999999999";

      const customApp = Fastify();
      customApp.setValidatorCompiler(validatorCompiler);
      customApp.setSerializerCompiler(serializerCompiler);
      await customApp.register(errorHandler);

      customApp.decorateRequest("tenantId", undefined);
      customApp.decorateRequest("userId", undefined);
      customApp.decorateRequest("userRole", undefined);
      customApp.decorateRequest("userPermissions", undefined);

      customApp.addHook("onRequest", async (req: any) => {
        req.tenantId = alternateTenantId;
        req.userId = mockUserId;
        req.userRole = Role.Member;
        req.userPermissions = [];
      });

      await customApp.register(photoRoutes, { prefix: "/photos" });
      await customApp.ready();

      vi.mocked(PhotoService.getPhotoStats).mockResolvedValue({
        data: { total: 5, byCategory: [{ category: "general", count: 5 }] },
      });

      const res = await customApp.inject({
        method: "GET",
        url: `/photos/projects/${mockProjectId}/stats`,
      });

      expect(res.statusCode).toBe(200);
      expect(PhotoService.getPhotoStats).toHaveBeenCalledWith(
        mockProjectId,
        alternateTenantId,
      );
    });
  });

  describe("DELETE /photos/:id", () => {
    const mockPhotoId = "55555555-5555-5555-5555-555555555555";

    it("successfully soft-deletes a photo and returns 204", async () => {
      vi.mocked(PhotoService.deletePhoto).mockResolvedValueOnce({
        data: true,
      });

      const res = await app.inject({
        method: "DELETE",
        url: `/photos/${mockPhotoId}`,
      });

      expect(res.statusCode).toBe(204);
      expect(PhotoService.deletePhoto).toHaveBeenCalledWith(
        mockPhotoId,
        mockTenantId,
      );
    });

    it("returns 404 when photo is not found or already deleted", async () => {
      vi.mocked(PhotoService.deletePhoto).mockResolvedValueOnce({
        error: "NOT_FOUND",
      });

      const res = await app.inject({
        method: "DELETE",
        url: `/photos/${mockPhotoId}`,
      });

      expect(res.statusCode).toBe(404);
      const body = res.json();
      expect(body.error?.code).toBe("NOT_FOUND");
    });

    it("returns 400 when photo id is not a valid UUID", async () => {
      const res = await app.inject({
        method: "DELETE",
        url: "/photos/invalid-uuid",
      });

      expect(res.statusCode).toBe(400);
      expect(PhotoService.deletePhoto).not.toHaveBeenCalled();
    });

    it("returns 403 when user lacks Owner or Admin role", async () => {
      currentRole = Role.Member;

      const res = await app.inject({
        method: "DELETE",
        url: `/photos/${mockPhotoId}`,
      });

      expect(res.statusCode).toBe(403);
      expect(PhotoService.deletePhoto).not.toHaveBeenCalled();
    });
  });
});
