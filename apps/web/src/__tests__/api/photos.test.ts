import { describe, it, expect, vi, type Mock } from "vitest";
import { photoApi } from "@/lib/api/photos.api";
import { api } from "@/lib/api/core";

vi.mock("@/lib/api/core", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("Photo API Client ", () => {
  const projectId = "11111111-1111-1111-1111-111111111111";
  const photoId = "22222222-2222-2222-2222-222222222222";

  it("fetches photo statistics and unwraps data envelope", async () => {
    const mockStats = {
      total: 15,
      byCategory: [
        { category: "progress", count: 8 },
        { category: "safety", count: 4 },
        { category: "issue", count: 3 },
      ],
    };

    (api.get as Mock).mockResolvedValue({
      data: { success: true, data: mockStats },
    });

    const result = await photoApi.getStats(projectId);

    expect(api.get).toHaveBeenCalledWith(`/photos/projects/${projectId}/stats`);
    expect(result).toEqual(mockStats);
    expect(result.total).toBe(15);
    expect(result.byCategory).toHaveLength(3);
  });

  it("handles zero stats gracefully when project has no photos", async () => {
    const mockEmptyStats = {
      total: 0,
      byCategory: [],
    };

    (api.get as Mock).mockResolvedValue({
      data: { success: true, data: mockEmptyStats },
    });

    const result = await photoApi.getStats(projectId);

    expect(api.get).toHaveBeenCalledWith(`/photos/projects/${projectId}/stats`);
    expect(result.total).toBe(0);
    expect(result.byCategory).toEqual([]);
  });

  it("lists project photos with optional filter parameters", async () => {
    const mockPhotos = {
      items: [
        {
          id: photoId,
          url: "https://example.com/p1.jpg",
          category: "progress",
        },
      ],
      meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
    };

    (api.get as Mock).mockResolvedValue({
      data: { success: true, data: mockPhotos },
    });

    const params = { category: "progress", page: "1", limit: "20" };
    const result = await photoApi.listByProject(projectId, params);

    expect(api.get).toHaveBeenCalledWith(`/photos/projects/${projectId}`, {
      params,
    });
    expect(result).toEqual(mockPhotos);
  });

  it("retrieves photos grouped by date", async () => {
    const mockByDate = [
      {
        date: "2026-10-01",
        photos: [{ id: photoId, url: "https://example.com/p1.jpg" }],
        count: 1,
      },
    ];

    (api.get as Mock).mockResolvedValue({
      data: { success: true, data: mockByDate },
    });

    const result = await photoApi.getByDate(projectId);

    expect(api.get).toHaveBeenCalledWith(
      `/photos/projects/${projectId}/by-date`,
    );
    expect(result).toEqual(mockByDate);
  });

  it("retrieves single photo by id", async () => {
    const mockPhoto = {
      id: photoId,
      url: "https://example.com/p1.jpg",
      caption: "Foundation poured",
    };

    (api.get as Mock).mockResolvedValue({
      data: { success: true, data: mockPhoto },
    });

    const result = await photoApi.getById(photoId);

    expect(api.get).toHaveBeenCalledWith(`/photos/${photoId}`);
    expect(result).toEqual(mockPhoto);
  });

  it("updates photo annotations and metadata", async () => {
    const payload = {
      caption: "Updated caption",
      annotations: [{ type: "rectangle", x: 10, y: 20 }],
    };
    const mockUpdated = { id: photoId, ...payload };

    (api.patch as Mock).mockResolvedValue({
      data: { success: true, data: mockUpdated },
    });

    const result = await photoApi.update(photoId, payload);

    expect(api.patch).toHaveBeenCalledWith(`/photos/${photoId}`, payload);
    expect(result).toEqual(mockUpdated);
  });

  it("deletes photo by id", async () => {
    (api.delete as Mock).mockResolvedValue({ status: 204 });

    await photoApi.delete(photoId);

    expect(api.delete).toHaveBeenCalledWith(`/photos/${photoId}`);
  });
});
