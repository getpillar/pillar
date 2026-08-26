import { describe, it, expect, vi, beforeEach } from "vitest";
import { searchApi } from "@/lib/api/search.api";
import { api } from "@/lib/api/core";

vi.mock("@/lib/api/core", () => ({
  api: {
    get: vi.fn(),
  },
}));

describe("Search API Client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("globalSearch calls GET /search with default all type", async () => {
    const mockResponse = {
      data: {
        status: "success",
        data: {
          results: {
            projects: [
              {
                id: "proj-1",
                type: "project" as const,
                title: "Downtown Tower",
                subtitle: "High-rise construction",
                badge: "active",
                href: "/projects/proj-1",
              },
            ],
            tasks: [],
            users: [],
            rfis: [],
            submittals: [],
            documents: [],
            changeOrders: [],
            purchaseOrders: [],
            vendors: [],
            subcontractors: [],
            equipment: [],
            dailyReports: [],
          },
          flatResults: [
            {
              id: "proj-1",
              type: "project" as const,
              title: "Downtown Tower",
              subtitle: "High-rise construction",
              badge: "active",
              href: "/projects/proj-1",
            },
          ],
          total: 1,
        },
      },
    };

    vi.mocked(api.get).mockResolvedValue(mockResponse);

    const result = await searchApi.globalSearch("tower");

    expect(api.get).toHaveBeenCalledWith("/search", {
      params: {
        q: "tower",
        type: "all",
        limit: undefined,
      },
    });
    expect(result.data.data.total).toBe(1);
    expect(result.data.data.results.projects[0].title).toBe("Downtown Tower");
  });

  it("globalSearch passes entity type and limit options", async () => {
    const mockResponse = {
      data: {
        status: "success",
        data: {
          results: {
            projects: [],
            tasks: [],
            users: [],
            rfis: [
              {
                id: "rfi-1",
                type: "rfi" as const,
                title: "RFI-001: Beam deflection",
                subtitle: "Project: Downtown Tower",
                badge: "open",
                href: "/projects/proj-1/rfis/rfi-1",
              },
            ],
            submittals: [],
            documents: [],
            changeOrders: [],
            purchaseOrders: [],
            vendors: [],
            subcontractors: [],
            equipment: [],
            dailyReports: [],
          },
          flatResults: [],
          total: 1,
        },
      },
    };

    vi.mocked(api.get).mockResolvedValue(mockResponse);

    await searchApi.globalSearch("beam", { type: "rfi", limit: 5 });

    expect(api.get).toHaveBeenCalledWith("/search", {
      params: {
        q: "beam",
        type: "rfi",
        limit: 5,
      },
    });
  });
});
