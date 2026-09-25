/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  searchService,
  SEARCH_CACHE_TTL_SECONDS,
} from "@/modules/search/services/search.service.js";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: { findMany: vi.fn() },
    task: { findMany: vi.fn() },
    user: { findMany: vi.fn() },
    rFI: { findMany: vi.fn() },
    submittal: { findMany: vi.fn() },
    document: { findMany: vi.fn() },
    changeOrder: { findMany: vi.fn() },
    purchaseOrder: { findMany: vi.fn() },
    vendor: { findMany: vi.fn() },
    subcontractor: { findMany: vi.fn() },
    equipment: { findMany: vi.fn() },
    dailyReport: { findMany: vi.fn() },
  },
}));

vi.mock("@/plugins/cache.plugin.js", () => {
  const store = new Map<string, string>();
  return {
    cacheService: {
      get: vi.fn().mockImplementation(async (key: string) => {
        const item = store.get(key);
        return item ? JSON.parse(item) : null;
      }),
      set: vi.fn().mockImplementation(async (key: string, value: any) => {
        store.set(key, JSON.stringify(value));
      }),
      del: vi.fn().mockImplementation(async (key: string) => {
        store.delete(key);
      }),
      invalidateByTenantAndPattern: vi.fn().mockImplementation(async () => {}),
      generateListCacheKey: vi
        .fn()
        .mockImplementation((prefix: string, tenantId: string, params: any) => {
          return `${prefix}:${tenantId}:${params.q}:${params.type}:${params.limit}`;
        }),
      _store: store,
    },
  };
});

describe("Global Search Service — Optimization & Resilience (Rank 8)", () => {
  const tenantId = "tenant-search-123";

  beforeEach(() => {
    vi.clearAllMocks();
    (cacheService as any)._store.clear();

    // Default mock returns for all models
    (prisma.project.findMany as any).mockResolvedValue([
      {
        id: "proj-1",
        name: "Skyline Tower",
        description: "Commercial high-rise",
        status: "active",
        city: "Seattle",
        state: "WA",
      },
    ]);
    (prisma.task.findMany as any).mockResolvedValue([
      {
        id: "task-1",
        title: "Foundation pour",
        status: "in_progress",
        projectId: "proj-1",
        project: { name: "Skyline Tower" },
      },
    ]);
    (prisma.user.findMany as any).mockResolvedValue([]);
    (prisma.rFI.findMany as any).mockResolvedValue([
      {
        id: "rfi-1",
        rfiNumber: "RFI-001",
        subject: "Beam specification",
        status: "open",
        priority: "high",
        projectId: "proj-1",
        project: { name: "Skyline Tower" },
      },
    ]);
    (prisma.submittal.findMany as any).mockResolvedValue([]);
    (prisma.document.findMany as any).mockResolvedValue([]);
    (prisma.changeOrder.findMany as any).mockResolvedValue([]);
    (prisma.purchaseOrder.findMany as any).mockResolvedValue([]);
    (prisma.vendor.findMany as any).mockResolvedValue([]);
    (prisma.subcontractor.findMany as any).mockResolvedValue([]);
    (prisma.equipment.findMany as any).mockResolvedValue([]);
    (prisma.dailyReport.findMany as any).mockResolvedValue([]);
  });

  describe("Caching Behavior", () => {
    it("returns cached results on hit without calling database", async () => {
      const cachedData = {
        results: {
          projects: [
            {
              id: "cached-proj",
              type: "project",
              title: "Cached Project",
              subtitle: "Cached",
              href: "/projects/cached-proj",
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
            id: "cached-proj",
            type: "project",
            title: "Cached Project",
            subtitle: "Cached",
            href: "/projects/cached-proj",
          },
        ],
        total: 1,
      };

      (cacheService.get as any).mockResolvedValueOnce(cachedData);

      const res = await searchService.globalSearch("tower", tenantId);

      expect(cacheService.get).toHaveBeenCalledTimes(1);
      expect(prisma.project.findMany).not.toHaveBeenCalled();
      expect(prisma.rFI.findMany).not.toHaveBeenCalled();
      expect(res.results.projects[0]?.id).toBe("cached-proj");
      expect(res.total).toBe(1);
    });

    it("populates cache with 60s TTL on cache miss", async () => {
      const res = await searchService.globalSearch("Skyline", tenantId);

      expect(cacheService.get).toHaveBeenCalledTimes(1);
      expect(prisma.project.findMany).toHaveBeenCalledTimes(1);
      expect(cacheService.set).toHaveBeenCalledTimes(1);
      expect(cacheService.set).toHaveBeenCalledWith(
        expect.stringContaining("search:tenant-search-123"),
        expect.objectContaining({ total: expect.any(Number) }),
        SEARCH_CACHE_TTL_SECONDS,
      );
      expect(res.results.projects[0]?.title).toBe("Skyline Tower");
    });

    it("isolates cache keys between different tenants", async () => {
      await searchService.globalSearch("tower", "tenant-alpha");
      await searchService.globalSearch("tower", "tenant-beta");

      expect(cacheService.generateListCacheKey).toHaveBeenCalledWith(
        "search",
        "tenant-alpha",
        expect.objectContaining({ q: "tower" }),
      );
      expect(cacheService.generateListCacheKey).toHaveBeenCalledWith(
        "search",
        "tenant-beta",
        expect.objectContaining({ q: "tower" }),
      );
    });
  });

  describe("Resilient Execution & Timeout Handling", () => {
    it("gracefully continues when an auxiliary query fails", async () => {
      // Simulate error in equipment table
      (prisma.equipment.findMany as any).mockRejectedValueOnce(
        new Error("Connection pool busy"),
      );

      const res = await searchService.globalSearch("Skyline", tenantId, {
        skipCache: true,
      });

      // Successful entities still populated
      expect(res.results.projects.length).toBe(1);
      expect(res.results.projects[0]?.title).toBe("Skyline Tower");
      // Failed entity returns empty array
      expect(res.results.equipment).toEqual([]);
      expect(res.total).toBeGreaterThanOrEqual(1);
    });

    it("handles timeout gracefully without throwing unhandled exceptions", async () => {
      // Mock an indefinitely hanging query for dailyReport
      (prisma.dailyReport.findMany as any).mockImplementationOnce(
        () => new Promise((resolve) => setTimeout(resolve, 500)),
      );

      // Call search with a very short timeout of 50ms
      const res = await searchService.globalSearch("Skyline", tenantId, {
        timeoutMs: 50,
        skipCache: true,
      });

      expect(res).toBeDefined();
      expect(res.results).toBeDefined();
      expect(Array.isArray(res.flatResults)).toBe(true);
    });
  });

  describe("Query Scope & Targeting", () => {
    it("queries only targeted entity when type filter is provided", async () => {
      await searchService.globalSearch("Beam", tenantId, {
        type: "rfi",
        skipCache: true,
      });

      expect(prisma.rFI.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.project.findMany).not.toHaveBeenCalled();
      expect(prisma.task.findMany).not.toHaveBeenCalled();
      expect(prisma.vendor.findMany).not.toHaveBeenCalled();
    });

    it("returns empty result immediately for blank or whitespace query", async () => {
      const res = await searchService.globalSearch("   ", tenantId);

      expect(res.total).toBe(0);
      expect(res.flatResults).toEqual([]);
      expect(prisma.project.findMany).not.toHaveBeenCalled();
      expect(cacheService.get).not.toHaveBeenCalled();
    });

    it("passes limit correctly to Prisma take option", async () => {
      await searchService.globalSearch("Skyline", tenantId, {
        type: "project",
        limit: 15,
        skipCache: true,
      });

      expect(prisma.project.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 15,
        }),
      );
    });

    it("enforces tenantId and soft-delete (deletedAt: null) across applicable entity queries", async () => {
      // Test submittal
      await searchService.globalSearch("Concrete", tenantId, {
        type: "submittal",
        skipCache: true,
      });
      expect(prisma.submittal.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId,
            deletedAt: null,
          }),
        }),
      );

      // Test equipment
      await searchService.globalSearch("Excavator", tenantId, {
        type: "equipment",
        skipCache: true,
      });
      expect(prisma.equipment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tenantId,
            deletedAt: null,
          }),
        }),
      );
    });
  });

  describe("Cache Invalidation", () => {
    it("calls invalidateByTenantAndPattern for tenant", async () => {
      await searchService.invalidateSearchCache(tenantId);

      expect(cacheService.invalidateByTenantAndPattern).toHaveBeenCalledWith(
        tenantId,
        "*search*",
      );
    });
  });
});
