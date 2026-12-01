import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getBurnoutAlerts,
  getAvailability,
  getCapacitySummary,
} from "@/modules/labor/services/capacity.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    worker: {
      findMany: vi.fn(),
      count: vi.fn(),
      aggregate: vi.fn(),
    },
    shiftAssignment: {
      findMany: vi.fn(),
      groupBy: vi.fn(),
    },
    project: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn(),
    set: vi.fn(),
  },
}));

vi.mock("@/modules/labor/domain/capacity.rules.js", () => ({
  calculateCapacitySummary: vi.fn(() => ({
    totalCapacityHours: 160,
    scheduledHours: 80,
    utilizationRate: 50,
  })),
}));

import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { calculateCapacitySummary } from "@/modules/labor/domain/capacity.rules.js";

describe("Capacity Service — Pagination and Query Safety", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getBurnoutAlerts", () => {
    it("returns paginated alerts with default page=1 and limit=20", async () => {
      const mockWorkers = [
        {
          id: "worker-1",
          name: "Alice",
          role: "Carpenter",
          maxHoursPerWeek: 40,
        },
        {
          id: "worker-2",
          name: "Bob",
          role: "Electrician",
          maxHoursPerWeek: 40,
        },
        {
          id: "worker-3",
          name: "Charlie",
          role: "Plumber",
          maxHoursPerWeek: 40,
        },
      ];

      // Alice: 42 hrs (105% - critical), Bob: 34 hrs (85% - warning), Charlie: 20 hrs (50% - no alert)
      const mockShifts = [
        { workerId: "worker-1", hoursScheduled: 42 },
        { workerId: "worker-2", hoursScheduled: 34 },
        { workerId: "worker-3", hoursScheduled: 20 },
      ];

      vi.mocked(prisma.worker.findMany).mockResolvedValue(mockWorkers as never);
      vi.mocked(prisma.shiftAssignment.findMany).mockResolvedValue(
        mockShifts as never,
      );

      const result = await getBurnoutAlerts(tenantId);

      expect(prisma.worker.findMany).toHaveBeenCalledWith({
        where: {
          tenantId,
          isActive: true,
          deletedAt: null,
        },
      });

      expect(result.data).toHaveLength(2);
      expect(result.data[0]).toMatchObject({
        workerId: "worker-1",
        utilizationPercentage: 105,
        status: "critical",
      });
      expect(result.data[1]).toMatchObject({
        workerId: "worker-2",
        utilizationPercentage: 85,
        status: "warning",
      });
      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 2,
        totalPages: 1,
      });
    });

    it("supports custom page and limit for burnout alerts", async () => {
      const mockWorkers = [
        {
          id: "worker-1",
          name: "Alice",
          role: "Carpenter",
          maxHoursPerWeek: 40,
        },
        {
          id: "worker-2",
          name: "Bob",
          role: "Electrician",
          maxHoursPerWeek: 40,
        },
        {
          id: "worker-3",
          name: "Charlie",
          role: "Plumber",
          maxHoursPerWeek: 40,
        },
      ];

      const mockShifts = [
        { workerId: "worker-1", hoursScheduled: 44 }, // 110%
        { workerId: "worker-2", hoursScheduled: 40 }, // 100%
        { workerId: "worker-3", hoursScheduled: 36 }, // 90%
      ];

      vi.mocked(prisma.worker.findMany).mockResolvedValue(mockWorkers as never);
      vi.mocked(prisma.shiftAssignment.findMany).mockResolvedValue(
        mockShifts as never,
      );

      // Page 2 with limit 1
      const result = await getBurnoutAlerts(tenantId, { page: 2, limit: 1 });

      expect(result.data).toHaveLength(1);
      expect(result.data[0]?.workerId).toBe("worker-2");
      expect(result.pagination).toEqual({
        page: 2,
        limit: 1,
        total: 3,
        totalPages: 3,
      });
    });
  });

  describe("getAvailability", () => {
    it("returns BAD_REQUEST if date is missing", async () => {
      const result = await getAvailability(tenantId, {
        date: "",
      });

      expect(result).toEqual({ error: "BAD_REQUEST" });
    });

    it("applies pagination skip and take to worker query and counts total", async () => {
      const mockWorkers = [
        {
          id: "w-1",
          name: "John Doe",
          role: "Foreman",
          trade: "Carpentry",
          maxHoursPerWeek: 40,
        },
      ];

      const mockShifts = [
        {
          workerId: "w-1",
          hoursScheduled: 8,
          startTime: "08:00",
          endTime: "16:00",
          projectId: "proj-1",
        },
      ];

      vi.mocked(prisma.worker.findMany).mockResolvedValue(mockWorkers as never);
      vi.mocked(prisma.worker.count).mockResolvedValue(15);
      vi.mocked(prisma.shiftAssignment.findMany).mockResolvedValue(
        mockShifts as never,
      );

      const result = await getAvailability(tenantId, {
        date: "2026-11-04",
        trade: "Carpentry",
        page: 2,
        limit: 10,
      });

      expect(prisma.worker.findMany).toHaveBeenCalledWith({
        where: {
          tenantId,
          isActive: true,
          deletedAt: null,
          trade: "Carpentry",
        },
        skip: 10,
        take: 10,
        orderBy: [{ name: "asc" }],
      });

      expect(prisma.worker.count).toHaveBeenCalledWith({
        where: {
          tenantId,
          isActive: true,
          deletedAt: null,
          trade: "Carpentry",
        },
      });

      expect(prisma.shiftAssignment.findMany).toHaveBeenCalledWith({
        where: {
          tenantId,
          shiftDate: new Date("2026-11-04"),
          workerId: { in: ["w-1"] },
          status: { notIn: ["cancelled"] },
          deletedAt: null,
        },
      });

      expect("data" in result && result.data).toHaveLength(1);
      if ("data" in result && result.data) {
        expect(result.data[0]).toEqual({
          id: "w-1",
          name: "John Doe",
          role: "Foreman",
          trade: "Carpentry",
          scheduledHours: 8,
          maxHoursPerDay: 8,
          shifts: [
            {
              startTime: "08:00",
              endTime: "16:00",
              projectId: "proj-1",
            },
          ],
        });
        expect(result.pagination).toEqual({
          page: 2,
          limit: 10,
          total: 15,
          totalPages: 2,
        });
      }
    });

    it("handles zero workers on requested page without querying shifts", async () => {
      vi.mocked(prisma.worker.findMany).mockResolvedValue([]);
      vi.mocked(prisma.worker.count).mockResolvedValue(0);

      const result = await getAvailability(tenantId, {
        date: "2026-11-04",
        page: 1,
        limit: 20,
      });

      expect(prisma.shiftAssignment.findMany).not.toHaveBeenCalled();
      if ("data" in result) {
        expect(result.data).toEqual([]);
        expect(result.pagination).toEqual({
          page: 1,
          limit: 20,
          total: 0,
          totalPages: 0,
        });
      }
    });
  });

  describe("getCapacitySummary", () => {
    it("returns cached summary if present in Redis", async () => {
      const cached = { totalCapacityHours: 100, scheduledHours: 50 };
      vi.mocked(cacheService.get).mockResolvedValue(cached);

      const result = await getCapacitySummary(tenantId, {
        startDate: "2026-11-01",
        endDate: "2026-11-07",
      });

      expect(result.data).toBe(cached);
      expect(prisma.worker.aggregate).not.toHaveBeenCalled();
    });

    it("computes capacity summary using PostgreSQL aggregate and groupBy without unbounded findMany", async () => {
      vi.mocked(cacheService.get).mockResolvedValue(null);
      vi.mocked(prisma.worker.aggregate).mockResolvedValue({
        _count: { _all: 3 },
        _sum: { maxHoursPerWeek: 120 },
      } as never);
      vi.mocked(prisma.shiftAssignment.groupBy).mockResolvedValue([
        {
          projectId: "proj-1",
          workerId: "w-1",
          _sum: { hoursScheduled: 24 },
        },
      ] as never);
      vi.mocked(prisma.project.findMany).mockResolvedValue([
        { id: "proj-1", name: "Downtown Tower" },
      ] as never);

      const result = await getCapacitySummary(tenantId, {
        startDate: "2026-11-01",
        endDate: "2026-11-07",
        trade: "Electrical",
      });

      expect(prisma.worker.aggregate).toHaveBeenCalledWith({
        where: {
          tenantId,
          isActive: true,
          deletedAt: null,
          trade: "Electrical",
        },
        _count: { _all: true },
        _sum: { maxHoursPerWeek: true },
      });
      expect(prisma.shiftAssignment.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          by: ["projectId", "workerId"],
          where: expect.objectContaining({
            tenantId,
            worker: {
              is: {
                tenantId,
                isActive: true,
                deletedAt: null,
                trade: "Electrical",
              },
            },
          }),
          _sum: { hoursScheduled: true },
        }),
      );
      expect(prisma.project.findMany).toHaveBeenCalledWith({
        where: { id: { in: ["proj-1"] }, tenantId, deletedAt: null },
        select: { id: true, name: true },
        take: 1,
      });
      expect(calculateCapacitySummary).toHaveBeenCalledWith(
        expect.objectContaining({
          workerAggregate: { count: 3, totalMaxHoursPerWeek: 120 },
          shifts: [
            {
              projectId: "proj-1",
              projectName: "Downtown Tower",
              workerId: "w-1",
              hoursScheduled: 24,
            },
          ],
        }),
      );
      expect(result.data).toEqual({
        date: "2026-11-01 to 2026-11-07",
        totalCapacityHours: 160,
        scheduledHours: 80,
        utilizationRate: 50,
      });
    });
  });
});
