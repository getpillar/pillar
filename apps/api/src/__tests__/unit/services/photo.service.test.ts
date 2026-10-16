/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getPhotos,
  getPhotosByDate,
  getPhotoById,
  uploadPhoto,
  bulkUploadPhotos,
  updatePhoto,
  deletePhoto,
  getPhotoStats,
} from "@/modules/documents/services/photo.service.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    photo: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      updateMany: vi.fn(),
      groupBy: vi.fn(),
      create: vi.fn(),
      createMany: vi.fn(),
    },
    project: {
      findFirst: vi.fn(),
    },
  },
}));

describe("PhotoService - Soft Delete & deletedAt Filter Suite (DOC-4)", () => {
  const tenantId = "tenant-test-123";
  const projectId = "proj-test-456";
  const photoId = "photo-test-789";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getPhotos", () => {
    it("should filter out soft-deleted photos with deletedAt: null", async () => {
      vi.mocked(prisma.photo.findMany).mockResolvedValueOnce([]);
      vi.mocked(prisma.photo.count).mockResolvedValueOnce(0);

      await getPhotos({ projectId, tenantId });

      expect(prisma.photo.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId,
            tenantId,
            deletedAt: null,
          }),
        }),
      );
      expect(prisma.photo.count).toHaveBeenCalledWith({
        where: expect.objectContaining({
          projectId,
          tenantId,
          deletedAt: null,
        }),
      });
    });

    it("should combine deletedAt: null with category and date filters", async () => {
      vi.mocked(prisma.photo.findMany).mockResolvedValueOnce([]);
      vi.mocked(prisma.photo.count).mockResolvedValueOnce(0);

      await getPhotos({
        projectId,
        tenantId,
        category: "progress",
        startDate: "2026-01-01",
        endDate: "2026-01-31",
      });

      expect(prisma.photo.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId,
            tenantId,
            deletedAt: null,
            category: "progress",
            takenAt: expect.any(Object),
          }),
        }),
      );
    });
  });

  describe("getPhotosByDate", () => {
    it("should filter out soft-deleted photos with deletedAt: null", async () => {
      vi.mocked(prisma.photo.findMany).mockResolvedValueOnce([]);

      await getPhotosByDate(projectId, tenantId);

      expect(prisma.photo.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            projectId,
            tenantId,
            deletedAt: null,
          },
        }),
      );
    });
  });

  describe("getPhotoById", () => {
    it("should filter by deletedAt: null when fetching single photo", async () => {
      vi.mocked(prisma.photo.findFirst).mockResolvedValueOnce({
        id: photoId,
        tenantId,
        projectId,
        deletedAt: null,
      } as any);

      const result = await getPhotoById(photoId, tenantId);

      expect(result).toHaveProperty("data");
      expect(prisma.photo.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: photoId,
            tenantId,
            deletedAt: null,
          },
        }),
      );
    });

    it("should return NOT_FOUND if photo is soft-deleted", async () => {
      vi.mocked(prisma.photo.findFirst).mockResolvedValueOnce(null);

      const result = await getPhotoById(photoId, tenantId);

      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });

  describe("updatePhoto", () => {
    it("should scope update and refetch to non-deleted photo", async () => {
      vi.mocked(prisma.photo.updateMany).mockResolvedValueOnce({ count: 1 });
      vi.mocked(prisma.photo.findFirst).mockResolvedValueOnce({
        id: photoId,
        tenantId,
        caption: "Updated",
        deletedAt: null,
      } as any);

      const result = await updatePhoto(photoId, tenantId, {
        caption: "Updated",
      });

      expect(result).toHaveProperty("data");
      expect(prisma.photo.updateMany).toHaveBeenCalledWith({
        where: { id: photoId, tenantId, deletedAt: null },
        data: { caption: "Updated" },
      });
      expect(prisma.photo.findFirst).toHaveBeenCalledWith({
        where: { id: photoId, tenantId, deletedAt: null },
      });
    });

    it("should return NOT_FOUND if attempting to update soft-deleted photo", async () => {
      vi.mocked(prisma.photo.updateMany).mockResolvedValueOnce({ count: 0 });

      const result = await updatePhoto(photoId, tenantId, {
        caption: "Updated",
      });

      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });

  describe("getPhotoStats", () => {
    it("should filter out soft-deleted photos from count and groupBy stats", async () => {
      vi.mocked(prisma.photo.count).mockResolvedValueOnce(10);
      vi.mocked(prisma.photo.groupBy).mockResolvedValueOnce([
        { category: "progress", _count: 6 },
        { category: "safety", _count: 4 },
      ] as any);

      const result = await getPhotoStats(projectId, tenantId);

      expect(result.data.total).toBe(10);
      expect(prisma.photo.count).toHaveBeenCalledWith({
        where: { projectId, tenantId, deletedAt: null },
      });
      expect(prisma.photo.groupBy).toHaveBeenCalledWith({
        by: ["category"],
        where: { projectId, tenantId, deletedAt: null },
        _count: true,
      });
    });
  });

  describe("deletePhoto (DOC-3)", () => {
    it("should soft-delete photo by setting deletedAt and scoping to non-deleted records", async () => {
      vi.mocked(prisma.photo.updateMany).mockResolvedValueOnce({ count: 1 });

      const result = await deletePhoto(photoId, tenantId);

      expect(result).toEqual({ data: true });
      expect(prisma.photo.updateMany).toHaveBeenCalledWith({
        where: { id: photoId, tenantId, deletedAt: null },
        data: expect.objectContaining({
          deletedAt: expect.any(Date),
        }),
      });
    });

    it("should return NOT_FOUND if photo does not exist or was already deleted", async () => {
      vi.mocked(prisma.photo.updateMany).mockResolvedValueOnce({ count: 0 });

      const result = await deletePhoto(photoId, tenantId);

      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });

  describe("uploadPhoto & bulkUploadPhotos Project Validation", () => {
    it("uploadPhoto scopes project lookup with deletedAt: null", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce({
        id: projectId,
        tenantId,
        deletedAt: null,
      } as any);
      vi.mocked(prisma.photo.create).mockResolvedValueOnce({
        id: photoId,
        projectId,
        tenantId,
        url: "https://example.com/p.jpg",
      } as any);

      const result = await uploadPhoto({
        tenantId,
        userId: "user-1",
        projectId,
        url: "https://example.com/p.jpg",
      });

      expect(result).toHaveProperty("data");
      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
      });
    });

    it("uploadPhoto returns NOT_FOUND when project is soft-deleted or does not exist", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce(null);

      const result = await uploadPhoto({
        tenantId,
        userId: "user-1",
        projectId,
        url: "https://example.com/p.jpg",
      });

      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.photo.create).not.toHaveBeenCalled();
    });

    it("bulkUploadPhotos scopes project lookup with deletedAt: null", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce({
        id: projectId,
        tenantId,
        deletedAt: null,
      } as any);
      vi.mocked(prisma.photo.createMany).mockResolvedValueOnce({ count: 2 });

      const result = await bulkUploadPhotos({
        tenantId,
        userId: "user-1",
        projectId,
        photos: [
          { url: "https://example.com/p1.jpg" },
          { url: "https://example.com/p2.jpg" },
        ],
      });

      expect(result).toEqual({ data: { count: 2 } });
      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId, deletedAt: null },
      });
    });

    it("bulkUploadPhotos returns NOT_FOUND when project is soft-deleted", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValueOnce(null);

      const result = await bulkUploadPhotos({
        tenantId,
        userId: "user-1",
        projectId,
        photos: [{ url: "https://example.com/p1.jpg" }],
      });

      expect(result).toEqual({ error: "NOT_FOUND" });
      expect(prisma.photo.createMany).not.toHaveBeenCalled();
    });
  });
});
