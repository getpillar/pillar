/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockPrisma } = vi.hoisted(() => {
  const mock: any = {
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
  };
  mock.$transaction = vi.fn(async (arg: any) => {
    if (typeof arg === "function") {
      return arg(mock);
    }
    return Array.isArray(arg) ? Promise.all(arg) : arg;
  });
  return { mockPrisma: mock };
});

vi.mock("@pillar/database", () => ({
  prisma: mockPrisma,
  Prisma: {
    PrismaClientKnownRequestError: class PrismaClientKnownRequestError extends Error {
      code: string;
      meta?: Record<string, unknown>;
      constructor(
        message: string,
        {
          code,
          meta,
        }: {
          code: string;
          clientVersion?: string;
          meta?: Record<string, unknown>;
        },
      ) {
        super(message);
        this.name = "PrismaClientKnownRequestError";
        this.code = code;
        this.meta = meta;
      }
    },
  },
}));

vi.mock("@/modules/labor/domain/geofence.rules.js", () => ({
  isWithinGeofence: vi.fn(() => true),
}));

import {
  clockIn,
  clockOut,
  getProjectTimecards,
  getWeeklySummary,
} from "@/modules/labor/services/timecard.service.js";
import { prisma, Prisma } from "@pillar/database";

describe("Timecard Service — Tenant Isolation Unit Tests", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const otherTenantId = "99999999-9999-9999-9999-999999999999";
  const entryId = "22222222-2222-2222-2222-222222222222";
  const timecardId = "33333333-3333-3333-3333-333333333333";
  const projectId = "44444444-4444-4444-4444-444444444444";
  const workerId = "55555555-5555-5555-5555-555555555555";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("clockIn (TOCTOU Race Condition Prevention)", () => {
    it("returns NOT_FOUND when the project does not exist for the tenant", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue(null);

      const result = await clockIn({
        tenantId,
        projectId,
        workerId,
      });

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { id: projectId, tenantId },
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
    });

    it("successfully creates timecard and entry when no active entry exists", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
        latitude: 37.7749,
        longitude: -122.4194,
        geofenceRadius: 100,
      } as any);

      const mockTimecard = {
        id: timecardId,
        tenantId,
        workerId,
        projectId,
        cardDate: new Date(),
      };
      vi.mocked(prisma.timecard.findFirst).mockResolvedValue(
        mockTimecard as any,
      );
      vi.mocked(prisma.timecardEntry.findFirst).mockResolvedValue(null);

      const mockEntry = {
        id: entryId,
        timecardId,
        tenantId,
        clockInAt: new Date("2026-11-20T08:00:00Z"),
        clockInLat: 37.7749,
        clockInLng: -122.4194,
        clockInAccuracy: 10,
        clockInWithinFence: true,
        entryType: "regular",
      };
      vi.mocked(prisma.timecardEntry.create).mockResolvedValue(
        mockEntry as any,
      );

      const result = await clockIn({
        tenantId,
        projectId,
        workerId,
        latitude: 37.7749,
        longitude: -122.4194,
        accuracy: 10,
      });

      if (result.error) {
        throw new Error(`Expected clockIn to succeed but got ${result.error}`);
      }

      expect(result.data.id).toBe(entryId);
      expect(result.data.timecardId).toBe(timecardId);
      expect(prisma.timecardEntry.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          timecardId,
          tenantId,
          clockInWithinFence: true,
        }),
      });
    });

    it("returns BAD_REQUEST when an active un-clocked entry already exists on the timecard", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
      } as any);

      const mockTimecard = {
        id: timecardId,
        tenantId,
        workerId,
        projectId,
        cardDate: new Date(),
      };
      vi.mocked(prisma.timecard.findFirst).mockResolvedValue(
        mockTimecard as any,
      );
      // Already clocked in entry
      vi.mocked(prisma.timecardEntry.findFirst).mockResolvedValue({
        id: "active-entry-1",
        timecardId,
        clockOutAt: null,
      } as any);

      const result = await clockIn({
        tenantId,
        projectId,
        workerId,
      });

      expect(result).toEqual({ error: "BAD_REQUEST" });
      expect(prisma.timecardEntry.create).not.toHaveBeenCalled();
    });

    it("catches P2002 duplicate key error from PostgreSQL partial unique index and returns BAD_REQUEST", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
      } as any);

      const mockTimecard = {
        id: timecardId,
        tenantId,
        workerId,
        projectId,
        cardDate: new Date(),
      };
      vi.mocked(prisma.timecard.findFirst).mockResolvedValue(
        mockTimecard as any,
      );
      vi.mocked(prisma.timecardEntry.findFirst).mockResolvedValue(null);

      // Simulate concurrent race: PostgreSQL rejects simultaneous insert via timecard_entries_active_clock_in_idx
      const p2002Error = new (Prisma as any).PrismaClientKnownRequestError(
        "Unique constraint failed on the constraint: timecard_entries_active_clock_in_idx",
        {
          code: "P2002",
          meta: { target: ["timecard_entries_active_clock_in_idx"] },
        },
      );
      vi.mocked(prisma.timecardEntry.create).mockRejectedValue(p2002Error);

      const result = await clockIn({
        tenantId,
        projectId,
        workerId,
      });

      expect(result).toEqual({ error: "BAD_REQUEST" });
    });

    it("safely handles concurrent timecard creation P2002 collision by re-fetching existing timecard", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
      } as any);

      const mockTimecard = {
        id: timecardId,
        tenantId,
        workerId,
        projectId,
        cardDate: new Date(),
      };
      // 1st findFirst returns null
      // create throws P2002 because concurrent request created it
      // 2nd findFirst returns the newly created timecard
      vi.mocked(prisma.timecard.findFirst)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(mockTimecard as any);

      const timecardP2002 = new (Prisma as any).PrismaClientKnownRequestError(
        "Unique constraint failed on the constraint: timecards_workerId_projectId_cardDate_key",
        { code: "P2002" },
      );
      vi.mocked(prisma.timecard.create).mockRejectedValue(timecardP2002);
      vi.mocked(prisma.timecardEntry.findFirst).mockResolvedValue(null);

      const mockEntry = {
        id: entryId,
        timecardId,
        tenantId,
        clockInAt: new Date(),
        entryType: "regular",
      };
      vi.mocked(prisma.timecardEntry.create).mockResolvedValue(
        mockEntry as any,
      );

      const result = await clockIn({
        tenantId,
        projectId,
        workerId,
      });

      if (result.error) {
        throw new Error(`Expected clockIn to succeed but got ${result.error}`);
      }

      expect(result.data.timecardId).toBe(timecardId);
      expect(prisma.timecard.findFirst).toHaveBeenCalledTimes(2);
    });

    it("correctly attributes evening shift in California (02:00 UTC next day) to the current local day (REL-02)", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
        timezone: "America/Los_Angeles",
      } as any);

      const expectedCardDate = new Date("2026-11-20T00:00:00.000Z");
      const mockTimecard = {
        id: timecardId,
        tenantId,
        workerId,
        projectId,
        cardDate: expectedCardDate,
      };
      vi.mocked(prisma.timecard.findFirst).mockResolvedValue(
        mockTimecard as any,
      );
      vi.mocked(prisma.timecardEntry.findFirst).mockResolvedValue(null);

      const mockEntry = {
        id: entryId,
        timecardId,
        tenantId,
        clockInAt: new Date("2026-11-21T02:00:00.000Z"),
        entryType: "regular",
      };
      vi.mocked(prisma.timecardEntry.create).mockResolvedValue(
        mockEntry as any,
      );

      const result = await clockIn({
        tenantId,
        projectId,
        workerId,
        clockIn: "2026-11-21T02:00:00.000Z", // 6:00 PM PST on Nov 20
      });

      if (result.error) {
        throw new Error(`Expected clockIn to succeed but got ${result.error}`);
      }

      expect(prisma.timecard.findFirst).toHaveBeenCalledWith({
        where: {
          tenantId,
          workerId,
          projectId,
          cardDate: expectedCardDate,
          deletedAt: null,
        },
      });
      expect(result.data.clockIn).toBe("2026-11-21T02:00:00.000Z");
    });

    it("falls back to project US state when project.timezone is not explicitly set (REL-02)", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
        state: "CA",
        timezone: null,
      } as any);

      const expectedCardDate = new Date("2026-11-20T00:00:00.000Z");
      const mockTimecard = {
        id: timecardId,
        tenantId,
        workerId,
        projectId,
        cardDate: expectedCardDate,
      };
      vi.mocked(prisma.timecard.findFirst).mockResolvedValue(
        mockTimecard as any,
      );
      vi.mocked(prisma.timecardEntry.findFirst).mockResolvedValue(null);

      const mockEntry = {
        id: entryId,
        timecardId,
        tenantId,
        clockInAt: new Date("2026-11-21T02:00:00.000Z"),
        entryType: "regular",
      };
      vi.mocked(prisma.timecardEntry.create).mockResolvedValue(
        mockEntry as any,
      );

      const result = await clockIn({
        tenantId,
        projectId,
        workerId,
        clockIn: "2026-11-21T02:00:00.000Z",
      });

      if (result.error) {
        throw new Error(`Expected clockIn to succeed but got ${result.error}`);
      }

      expect(prisma.timecard.findFirst).toHaveBeenCalledWith({
        where: {
          tenantId,
          workerId,
          projectId,
          cardDate: expectedCardDate,
          deletedAt: null,
        },
      });
    });

    it("respects explicit timezone param over project defaults (REL-02)", async () => {
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
        timezone: "UTC",
      } as any);

      const expectedCardDate = new Date("2026-11-20T00:00:00.000Z");
      const mockTimecard = {
        id: timecardId,
        tenantId,
        workerId,
        projectId,
        cardDate: expectedCardDate,
      };
      vi.mocked(prisma.timecard.findFirst).mockResolvedValue(
        mockTimecard as any,
      );
      vi.mocked(prisma.timecardEntry.findFirst).mockResolvedValue(null);

      const mockEntry = {
        id: entryId,
        timecardId,
        tenantId,
        clockInAt: new Date("2026-11-21T02:00:00.000Z"),
        entryType: "regular",
      };
      vi.mocked(prisma.timecardEntry.create).mockResolvedValue(
        mockEntry as any,
      );

      const result = await clockIn({
        tenantId,
        projectId,
        workerId,
        clockIn: "2026-11-21T02:00:00.000Z",
        timezone: "America/Los_Angeles",
      });

      if (result.error) {
        throw new Error(`Expected clockIn to succeed but got ${result.error}`);
      }

      expect(prisma.timecard.findFirst).toHaveBeenCalledWith({
        where: {
          tenantId,
          workerId,
          projectId,
          cardDate: expectedCardDate,
          deletedAt: null,
        },
      });
    });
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

  describe("getWeeklySummary", () => {
    it("aggregates weekly summaries typed with TimecardSummary and scopes tenantId and deletedAt: null", async () => {
      const worker1Id = "worker-1111-1111";
      const worker2Id = "worker-2222-2222";

      const mockTimecards = [
        {
          id: "tc-1",
          tenantId,
          projectId,
          workerId: worker1Id,
          cardDate: new Date("2026-11-01T00:00:00.000Z"),
          totalHours: 8,
          worker: { id: worker1Id, name: "Alice Developer" },
        },
        {
          id: "tc-2",
          tenantId,
          projectId,
          workerId: worker1Id,
          cardDate: new Date("2026-11-02T00:00:00.000Z"),
          totalHours: 4.5,
          worker: { id: worker1Id, name: "Alice Developer" },
        },
        {
          id: "tc-3",
          tenantId,
          projectId,
          workerId: worker2Id,
          cardDate: new Date("2026-11-01T00:00:00.000Z"),
          totalHours: 7,
          worker: { id: worker2Id, name: "Bob Builder" },
        },
      ];

      vi.mocked(prisma.timecard.findMany).mockResolvedValue(
        mockTimecards as never,
      );
      vi.mocked(prisma.project.findFirst).mockResolvedValue({
        id: projectId,
        tenantId,
        timezone: "America/Los_Angeles",
        state: "CA",
      } as any);

      const result = await getWeeklySummary(tenantId, { projectId });

      expect(prisma.timecard.findMany).toHaveBeenCalledWith({
        where: {
          tenantId,
          deletedAt: null,
          cardDate: { gte: expect.any(Date) },
          projectId,
        },
        include: { worker: true },
      });

      expect(result.data).toHaveLength(2);
      expect(result.data).toEqual([
        {
          workerId: worker1Id,
          workerName: "Alice Developer",
          totalHours: 12.5,
          days: {
            "2026-11-01": 8,
            "2026-11-02": 4.5,
          },
        },
        {
          workerId: worker2Id,
          workerName: "Bob Builder",
          totalHours: 7,
          days: {
            "2026-11-01": 7,
          },
        },
      ]);
    });

    it("does not include projectId filter when not supplied in query", async () => {
      vi.mocked(prisma.timecard.findMany).mockResolvedValue([]);

      const result = await getWeeklySummary(tenantId, {});

      expect(prisma.timecard.findMany).toHaveBeenCalledWith({
        where: {
          tenantId,
          deletedAt: null,
          cardDate: { gte: expect.any(Date) },
        },
        include: { worker: true },
      });

      expect(result.data).toEqual([]);
    });
  });
});
