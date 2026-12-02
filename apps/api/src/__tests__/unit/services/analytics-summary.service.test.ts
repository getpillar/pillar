/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import {
  getAnalyticsSummary,
  invalidateAnalyticsSummary,
  streamAnalyticsExport,
  ANALYTICS_CACHE_TTL_SECONDS,
} from "@/modules/analytics/services/analytics.service.js";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      project: { findMany: vi.fn() },
      budgetItem: { groupBy: vi.fn() },
      task: { groupBy: vi.fn(), count: vi.fn() },
      expense: { groupBy: vi.fn(), findMany: vi.fn() },
      rFI: { findMany: vi.fn() },
      safetyIncident: { findMany: vi.fn() },
    },
  };
});

vi.mock("@/plugins/cache.plugin.js", () => {
  const store = new Map<string, any>();
  return {
    cacheService: {
      get: vi.fn(async (key: string) => store.get(key) || null),
      set: vi.fn(async (key: string, val: any) => {
        store.set(key, val);
      }),
      del: vi.fn(async (key: string) => {
        store.delete(key);
      }),
      _store: store,
    },
  };
});

describe("Analytics Summary Service — Query Consolidation & Caching (APP-5)", () => {
  const tenantId = "tenant-analytics-555";

  beforeEach(() => {
    vi.clearAllMocks();
    (cacheService as any)._store.clear();

    // Default mock data for cold-cache calculation
    vi.mocked(prisma.project.findMany).mockResolvedValue([
      {
        id: "proj-1",
        name: "Harbor Center",
        status: "active",
        budget: 1000000 as any,
        _count: { tasks: 12 },
      } as any,
    ]);

    vi.mocked(prisma.budgetItem.groupBy).mockImplementation((async (
      args: any,
    ) => {
      if (args.by.includes("projectId")) {
        return [
          {
            projectId: "proj-1",
            _sum: { estimatedCost: 900000, actualCost: 400000 },
          },
        ];
      }
      if (args.by.includes("status")) {
        return [
          { status: "approved", _count: 8 },
          { status: "pending", _count: 2 },
        ];
      }
      if (args.by.includes("category")) {
        return [
          {
            category: "Concrete",
            _sum: { estimatedCost: 500000, actualCost: 250000 },
          },
        ];
      }
      return [];
    }) as any);

    vi.mocked(prisma.task.groupBy).mockResolvedValue([
      { projectId: "proj-1", status: "completed", _count: 6 },
      { projectId: "proj-1", status: "in_progress", _count: 4 },
      { projectId: "proj-1", status: "pending", _count: 2 },
    ] as any);

    vi.mocked(prisma.expense.groupBy).mockResolvedValue([
      { category: "Materials", _sum: { amount: 150000 }, _count: 5 },
    ] as any);

    vi.mocked(prisma.expense.findMany).mockResolvedValue([
      {
        id: "exp-1",
        description: "Rebar delivery",
        amount: 25000 as any,
        category: "Materials",
        expenseDate: new Date("2026-09-01"),
        vendor: "Acme Steel",
        project: { name: "Harbor Center" },
      } as any,
    ]);

    vi.mocked(prisma.task.count).mockResolvedValue(1); // 1 overdue task

    vi.mocked(prisma.rFI.findMany).mockResolvedValue([
      {
        dateRequired: new Date(Date.now() - 86400000), // Overdue
        priority: "high", // Critical overdue
      },
      {
        dateRequired: new Date(Date.now() + 86400000), // Open, not overdue
        priority: "normal",
      },
    ] as any);

    vi.mocked(prisma.safetyIncident.findMany).mockResolvedValue([
      {
        severity: "critical",
        oshaRecordable: true,
      },
    ] as any);
  });

  it("returns cached summary on cache hit without executing any database queries (0 DB queries)", async () => {
    const cachedSummary = {
      overview: { totalProjects: 99, portfolioHealth: 88 },
      projectBreakdown: [],
    };
    (cacheService as any)._store.set(
      `analytics:${tenantId}:summary`,
      cachedSummary,
    );

    const result = await getAnalyticsSummary(tenantId);

    expect(result.data).toEqual(cachedSummary);
    expect(prisma.project.findMany).not.toHaveBeenCalled();
    expect(prisma.budgetItem.groupBy).not.toHaveBeenCalled();
    expect(prisma.task.groupBy).not.toHaveBeenCalled();
    expect(prisma.task.count).not.toHaveBeenCalled();
    expect(prisma.rFI.findMany).not.toHaveBeenCalled();
    expect(prisma.safetyIncident.findMany).not.toHaveBeenCalled();
  });

  it("calculates summary correctly and sets cache with 15-minute (900s) TTL on cache miss", async () => {
    const result = await getAnalyticsSummary(tenantId);

    expect(result.data).toBeDefined();
    expect(result.data.overview).toMatchObject({
      totalProjects: 1,
      activeProjects: 1,
      totalBudget: 1000000,
      totalEstimated: 900000,
      totalActual: 400000,
      activeTasks: 6, // 4 in_progress + 2 pending (derived from task.groupBy)
      overdueTasks: 1,
      openRfis: 2,
      openIncidents: 1,
    });

    // Verify cache was set with 900-second TTL
    expect(cacheService.set).toHaveBeenCalledWith(
      `analytics:${tenantId}:summary`,
      expect.objectContaining({ overview: expect.any(Object) }),
      ANALYTICS_CACHE_TTL_SECONDS,
    );
    expect(ANALYTICS_CACHE_TTL_SECONDS).toBe(900);
  });

  it("consolidates queries: does not fire redundant task count or multiple RFI/Incident counts", async () => {
    await getAnalyticsSummary(tenantId);

    // Redundant active tasks count was eliminated (only overdue tasks query is called)
    expect(prisma.task.count).toHaveBeenCalledTimes(1);
    expect(prisma.task.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { not: "completed" },
          dueDate: expect.any(Object),
          deletedAt: null,
        }),
      }),
    );

    // RFI counts consolidated into a single findMany
    expect(prisma.rFI.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.rFI.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { notIn: ["closed", "void", "answered"] },
          deletedAt: null,
        }),
        select: {
          dateRequired: true,
          priority: true,
        },
      }),
    );

    // Safety incident counts consolidated into a single findMany
    expect(prisma.safetyIncident.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.safetyIncident.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { notIn: ["resolved", "closed"] },
        }),
        select: {
          severity: true,
          oshaRecordable: true,
        },
      }),
    );
  });

  it("enforces deletedAt: null on soft-deletable models to preserve data integrity", async () => {
    await getAnalyticsSummary(tenantId);

    expect(prisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId,
          deletedAt: null,
        }),
      }),
    );

    expect(prisma.budgetItem.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId,
          deletedAt: null,
        }),
      }),
    );

    expect(prisma.task.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId,
          deletedAt: null,
        }),
      }),
    );
  });

  it("invalidates analytics summary cache key when invalidateAnalyticsSummary is invoked", async () => {
    (cacheService as any)._store.set(`analytics:${tenantId}:summary`, {
      stale: true,
    });

    await invalidateAnalyticsSummary(tenantId);

    expect(cacheService.del).toHaveBeenCalledWith(
      `analytics:${tenantId}:summary`,
    );
    expect(
      (cacheService as any)._store.get(`analytics:${tenantId}:summary`),
    ).toBeUndefined();
  });

  it("streams expense CSV export in bounded cursor batches (ARCH-04)", async () => {
    const mockExpenses = Array.from({ length: 500 }, (_, i) => ({
      id: `exp-batch1-${i}`,
      expenseDate: new Date("2026-10-01T00:00:00.000Z"),
      category: "Materials",
      vendor: "Acme",
      description: `Line item ${i}`,
      amount: 100 + i,
      project: { name: "Harbor Center" },
    }));
    const secondBatch = [
      {
        id: "exp-batch2-1",
        expenseDate: new Date("2026-09-30T00:00:00.000Z"),
        category: "Labor",
        vendor: "SteelCo",
        description: '=HYPERLINK("http://bad")',
        amount: 250,
        project: { name: "Harbor Center" },
      },
    ];

    vi.mocked(prisma.expense.findMany)
      .mockResolvedValueOnce(mockExpenses as any)
      .mockResolvedValueOnce(secondBatch as any);

    const chunks: string[] = [];
    for await (const chunk of streamAnalyticsExport(tenantId, "expenses")) {
      chunks.push(chunk);
    }

    expect(chunks.length).toBe(2);
    expect(prisma.expense.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.expense.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        cursor: { id: "exp-batch1-499" },
        skip: 1,
        take: 500,
      }),
    );
    expect(chunks[1]).toContain("'=HYPERLINK");
  });
});
