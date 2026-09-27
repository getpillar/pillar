/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  generateProjectForecast,
  getLatestProjectForecast,
} from "@/modules/analytics/services/forecaster.service";
import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin";

vi.mock("@pillar/database", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pillar/database")>();
  return {
    ...actual,
    prisma: {
      project: { findUnique: vi.fn() },
      task: { aggregate: vi.fn() },
      rFI: { count: vi.fn() },
      weatherDelay: { aggregate: vi.fn() },
      expense: { aggregate: vi.fn() },
      changeOrder: { aggregate: vi.fn() },
      projectForecast: { create: vi.fn(), findFirst: vi.fn() },
    },
  };
});

vi.mock("@/plugins/cache.plugin", () => {
  const store = new Map<string, unknown>();
  return {
    cacheService: {
      get: vi
        .fn()
        .mockImplementation(async (key: string) => store.get(key) ?? null),
      set: vi.fn().mockImplementation(async (key: string, val: unknown) => {
        store.set(key, val);
      }),
      del: vi.fn().mockImplementation(async (key: string) => {
        store.delete(key);
      }),
      _store: store,
    },
  };
});

describe("Forecaster Service (DB-3: Parallelize Forecaster Queries)", () => {
  const projectId = "proj-456";
  const tenantId = "tenant-456";

  beforeEach(() => {
    vi.clearAllMocks();
    (cacheService as any)._store.clear();

    // Default project mock with valid dates and budget
    vi.mocked(prisma.project.findUnique).mockResolvedValue({
      id: projectId,
      tenantId,
      startDate: new Date("2026-01-01"),
      estimatedEnd: new Date("2026-12-31"),
      budget: 1000000 as any,
    } as any);

    // Signal query default mocks
    vi.mocked(prisma.task.aggregate)
      .mockResolvedValueOnce({ _count: { _all: 50 } } as any) // total tasks
      .mockResolvedValueOnce({ _count: { _all: 25 } } as any); // completed tasks

    vi.mocked(prisma.rFI.count).mockResolvedValue(4);
    vi.mocked(prisma.weatherDelay.aggregate).mockResolvedValue({
      _sum: { hoursLost: 16 },
    } as any);
    vi.mocked(prisma.expense.aggregate).mockResolvedValue({
      _sum: { amount: 350000 as any },
    } as any);
    vi.mocked(prisma.changeOrder.aggregate).mockResolvedValue({
      _sum: { approvedCost: 50000 as any },
    } as any);

    (prisma.projectForecast.create as any).mockImplementation(
      async (args: any) => ({
        id: "fc-1",
        ...args.data,
        createdAt: new Date(),
      }),
    );

    vi.mocked(prisma.projectForecast.findFirst).mockResolvedValue(null);
  });

  describe("generateProjectForecast", () => {
    it("throws an error if the project is not found", async () => {
      vi.mocked(prisma.project.findUnique).mockResolvedValue(null);

      await expect(
        generateProjectForecast(projectId, tenantId),
      ).rejects.toThrow(
        "Project must have a start and estimated end date to forecast.",
      );
    });

    it("throws an error if project is missing startDate or estimatedEnd", async () => {
      vi.mocked(prisma.project.findUnique).mockResolvedValue({
        id: projectId,
        tenantId,
        startDate: null,
        estimatedEnd: new Date("2026-12-31"),
        budget: 1000000 as any,
      } as any);

      await expect(
        generateProjectForecast(projectId, tenantId),
      ).rejects.toThrow(
        "Project must have a start and estimated end date to forecast.",
      );
    });

    it("executes all 6 signal queries concurrently and generates forecast successfully (DB-3)", async () => {
      const forecast = await generateProjectForecast(projectId, tenantId);

      expect(forecast).toBeDefined();
      expect(forecast.projectId).toBe(projectId);
      expect(forecast.tenantId).toBe(tenantId);
      expect(forecast.predictedEndDate).toBeInstanceOf(Date);
      expect(forecast.scheduleRiskScore).toBeDefined();

      // Verify task aggregates: total and completed
      expect(prisma.task.aggregate).toHaveBeenCalledTimes(2);
      expect(prisma.task.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId,
            tenantId,
            deletedAt: null,
          }),
          _count: { _all: true },
        }),
      );
      expect(prisma.task.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId,
            tenantId,
            status: "completed",
            deletedAt: null,
          }),
          _count: { _all: true },
        }),
      );

      // Verify open RFIs count
      expect(prisma.rFI.count).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId,
            tenantId,
            deletedAt: null,
            status: { notIn: ["closed", "void", "answered"] },
          }),
        }),
      );

      // Verify weather delay hours lost
      expect(prisma.weatherDelay.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId,
            tenantId,
            deletedAt: null,
          }),
          _sum: { hoursLost: true },
        }),
      );

      // Verify expenses sum
      expect(prisma.expense.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId,
            tenantId,
            deletedAt: null,
            status: { not: "rejected" },
          }),
          _sum: { amount: true },
        }),
      );

      // Verify change orders sum
      expect(prisma.changeOrder.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            projectId,
            tenantId,
            deletedAt: null,
            status: "approved",
          }),
          _sum: { approvedCost: true },
        }),
      );

      // Verify persisted to database
      expect(prisma.projectForecast.create).toHaveBeenCalledTimes(1);

      // Verify cached in Redis with 300s TTL
      expect(cacheService.set).toHaveBeenCalledWith(
        `analytics:${tenantId}:${projectId}:forecast`,
        expect.anything(),
        300,
      );
    });
  });

  describe("getLatestProjectForecast", () => {
    it("returns cached forecast when available without querying DB", async () => {
      const cached = { id: "cached-fc", overallRiskScore: 30 };
      (cacheService as any)._store.set(
        `analytics:${tenantId}:${projectId}:forecast`,
        cached,
      );

      const result = await getLatestProjectForecast(projectId, tenantId);

      expect(result).toEqual(cached);
      expect(prisma.projectForecast.findFirst).not.toHaveBeenCalled();
    });

    it("queries database and populates cache when cache misses", async () => {
      const dbForecast = {
        id: "db-fc-1",
        projectId,
        tenantId,
        snapshotDate: new Date(),
      };
      vi.mocked(prisma.projectForecast.findFirst).mockResolvedValue(
        dbForecast as any,
      );

      const result = await getLatestProjectForecast(projectId, tenantId);

      expect(result).toEqual(dbForecast);
      expect(prisma.projectForecast.findFirst).toHaveBeenCalledWith({
        where: { projectId, tenantId },
        orderBy: { snapshotDate: "desc" },
      });
      expect(cacheService.set).toHaveBeenCalledWith(
        `analytics:${tenantId}:${projectId}:forecast`,
        dbForecast,
        300,
      );
    });

    it("returns null when no forecast exists in DB", async () => {
      vi.mocked(prisma.projectForecast.findFirst).mockResolvedValue(null);

      const result = await getLatestProjectForecast(projectId, tenantId);

      expect(result).toBeNull();
      expect(cacheService.set).not.toHaveBeenCalled();
    });
  });
});
