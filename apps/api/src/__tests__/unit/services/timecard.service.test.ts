import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  clockOut,
  getProjectTimecards,
} from "@/modules/labor/services/timecard.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
    },
    timecard: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    timecardEntry: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/modules/labor/domain/geofence.rules.js", () => ({
  isWithinGeofence: vi.fn(() => true),
}));

import { prisma } from "@pillar/database";

describe("Timecard Service — Tenant Isolation Unit Tests", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const otherTenantId = "99999999-9999-9999-9999-999999999999";
  const entryId = "22222222-2222-2222-2222-222222222222";
  const timecardId = "33333333-3333-3333-3333-333333333333";
  const projectId = "44444444-4444-4444-4444-444444444444";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("clockOut (Point 3.5)", () => {
    it("scopes tenantId directly in prisma.timecardEntry.findFirst query", async () => {
      vi.mocked(prisma.timecardEntry.findFirst).mockResolvedValue(null);

      const result = await clockOut({
        entryId,
        tenantId,
      });

      expect(prisma.timecardEntry.findFirst).toHaveBeenCalledWith({
        where: {
          id: entryId,
          tenantId,
          timecard: { tenantId },
          deletedAt: null,
        },
        include: { timecard: { include: { project: true } } },
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("returns NOT_FOUND when the entry belongs to a different tenant", async () => {
      // Because the database query filters by tenantId, a cross-tenant query returns null
      vi.mocked(prisma.timecardEntry.findFirst).mockResolvedValue(
        null as never,
      );

      const result = await clockOut({
        entryId,
        tenantId: otherTenantId,
      });

      expect(prisma.timecardEntry.findFirst).toHaveBeenCalledWith({
        where: {
          id: entryId,
          tenantId: otherTenantId,
          timecard: { tenantId: otherTenantId },
          deletedAt: null,
        },
        include: { timecard: { include: { project: true } } },
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("successfully clocks out and updates totals when entry belongs to the tenant", async () => {
      const clockInAt = new Date("2026-10-29T08:00:00.000Z");
      const mockEntry = {
        id: entryId,
        tenantId,
        timecardId,
        clockInAt,
        clockOutAt: null,
        entryType: "regular",
        timecard: {
          id: timecardId,
          tenantId,
          project: {
            id: projectId,
            latitude: 37.7749,
            longitude: -122.4194,
            geofenceRadius: 100,
          },
        },
      };

      vi.mocked(prisma.timecardEntry.findFirst).mockResolvedValue(
        mockEntry as never,
      );
      vi.mocked(prisma.timecardEntry.update).mockResolvedValue({
        ...mockEntry,
        clockOutAt: new Date("2026-10-29T16:00:00.000Z"),
        hoursWorked: 8,
      } as never);
      vi.mocked(prisma.timecardEntry.findMany).mockResolvedValue([
        {
          id: entryId,
          tenantId,
          timecardId,
          entryType: "regular",
          hoursWorked: 8,
          clockOutAt: new Date("2026-10-29T16:00:00.000Z"),
        },
      ] as never);
      vi.mocked(prisma.timecard.update).mockResolvedValue({} as never);

      const result = await clockOut({
        entryId,
        tenantId,
        clockOut: "2026-10-29T16:00:00.000Z",
      });

      expect(result.data).toBeDefined();
      expect(prisma.timecardEntry.findMany).toHaveBeenCalledWith({
        where: {
          timecardId,
          tenantId,
          clockOutAt: { not: null },
          deletedAt: null,
        },
      });
      expect(prisma.timecard.update).toHaveBeenCalledWith({
        where: { id: timecardId },
        data: {
          totalRegularHours: 8,
          totalOvertimeHours: 0,
          totalHours: 8,
        },
      });
    });

    it("returns BAD_REQUEST if the entry is already clocked out", async () => {
      vi.mocked(prisma.timecardEntry.findFirst).mockResolvedValue({
        id: entryId,
        tenantId,
        timecardId,
        clockInAt: new Date("2026-10-29T08:00:00.000Z"),
        clockOutAt: new Date("2026-10-29T12:00:00.000Z"),
        timecard: { id: timecardId, tenantId, project: {} },
      } as never);

      const result = await clockOut({
        entryId,
        tenantId,
      });

      expect(result).toEqual({ error: "BAD_REQUEST" });
    });
  });

  describe("getProjectTimecards pagination (Point 3.4)", () => {
    it("returns paginated timecards with worker and entries relations", async () => {
      const mockTimecards = [
        {
          id: timecardId,
          projectId,
          tenantId,
          cardDate: new Date("2026-10-29"),
          worker: { id: "worker-1", name: "Worker 1" },
          entries: [],
        },
      ];
      vi.mocked(prisma.timecard.findMany).mockResolvedValue(
        mockTimecards as never,
      );
      vi.mocked(prisma.timecard.count).mockResolvedValue(30);

      const result = await getProjectTimecards(projectId, tenantId, {
        page: 2,
        limit: 15,
        status: "open",
      });

      expect(prisma.timecard.findMany).toHaveBeenCalledWith({
        where: {
          projectId,
          tenantId,
          deletedAt: null,
          status: "open",
        },
        include: {
          worker: true,
          entries: {
            orderBy: { clockInAt: "asc" },
            where: { deletedAt: null },
          },
        },
        orderBy: { cardDate: "desc" },
        skip: 15,
        take: 15,
      });
      expect(prisma.timecard.count).toHaveBeenCalledWith({
        where: {
          projectId,
          tenantId,
          deletedAt: null,
          status: "open",
        },
      });
      expect(result.data).toEqual(mockTimecards);
      expect(result.pagination).toEqual({
        page: 2,
        limit: 15,
        total: 30,
        totalPages: 2,
      });
    });
  });
});
