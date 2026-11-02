import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  bulkCreateShifts,
  getProjectShifts,
  getWorkerShifts,
} from "@/modules/labor/services/shift.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    shiftAssignment: {
      findMany: vi.fn(),
      createMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

import { prisma } from "@pillar/database";

describe("Shift Service — bulkCreateShifts", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const projectId = "33333333-3333-3333-3333-333333333333";
  const worker1 = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const worker2 = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates shifts for workers with sanitized explicit attributes and no spread", async () => {
    vi.mocked(prisma.shiftAssignment.findMany).mockResolvedValue([]);
    vi.mocked(prisma.shiftAssignment.createMany).mockResolvedValue({
      count: 2,
    });

    const result = await bulkCreateShifts({
      tenantId,
      userId,
      workerIds: [worker1, worker2],
      projectId,
      shiftDate: "2026-11-01",
      startTime: "08:00",
      endTime: "16:30",
      hoursScheduled: 8,
      shiftType: "regular",
      taskDescription: "Framing Level 2",
    });

    expect(prisma.shiftAssignment.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.shiftAssignment.findMany).toHaveBeenCalledWith({
      where: {
        tenantId,
        workerId: worker1,
        shiftDate: new Date("2026-11-01"),
        status: { notIn: ["cancelled"] },
        deletedAt: null,
      },
      select: {
        startTime: true,
        endTime: true,
      },
    });

    expect(prisma.shiftAssignment.createMany).toHaveBeenCalledWith({
      data: [
        {
          tenantId,
          workerId: worker1,
          projectId,
          shiftDate: new Date("2026-11-01"),
          startTime: "08:00",
          endTime: "16:30",
          hoursScheduled: 8,
          shiftType: "regular",
          taskDescription: "Framing Level 2",
          status: "scheduled",
          notes: null,
          createdBy: userId,
        },
        {
          tenantId,
          workerId: worker2,
          projectId,
          shiftDate: new Date("2026-11-01"),
          startTime: "08:00",
          endTime: "16:30",
          hoursScheduled: 8,
          shiftType: "regular",
          taskDescription: "Framing Level 2",
          status: "scheduled",
          notes: null,
          createdBy: userId,
        },
      ],
    });

    expect(result).toEqual({
      data: { created: 2, requested: 2 },
    });
  });

  it("skips workers who have a conflict on ANY existing shift during that date", async () => {
    // Worker 1 has two existing shifts on this date: 06:00-08:00 and 14:00-18:00
    // The candidate shift is 13:00-15:00, which overlaps with the SECOND shift
    vi.mocked(prisma.shiftAssignment.findMany).mockImplementation(((
      args: unknown,
    ) => {
      const workerId = (args as { where?: { workerId?: string } })?.where
        ?.workerId;
      if (workerId === worker1) {
        return Promise.resolve([
          { startTime: "06:00", endTime: "08:00" },
          { startTime: "14:00", endTime: "18:00" },
        ]);
      }
      return Promise.resolve([]);
    }) as never);

    vi.mocked(prisma.shiftAssignment.createMany).mockResolvedValue({
      count: 1,
    });

    const result = await bulkCreateShifts({
      tenantId,
      userId,
      workerIds: [worker1, worker2],
      projectId,
      shiftDate: "2026-11-01",
      startTime: "13:00",
      endTime: "15:00",
      hoursScheduled: 2,
      shiftType: "regular",
    });

    // Only worker 2 should be scheduled; worker 1 had a conflict with shift 2
    expect(prisma.shiftAssignment.createMany).toHaveBeenCalledWith({
      data: [
        {
          tenantId,
          workerId: worker2,
          projectId,
          shiftDate: new Date("2026-11-01"),
          startTime: "13:00",
          endTime: "15:00",
          hoursScheduled: 2,
          shiftType: "regular",
          taskDescription: null,
          status: "scheduled",
          notes: null,
          createdBy: userId,
        },
      ],
    });

    expect(result).toEqual({
      data: { created: 1, requested: 2 },
    });
  });

  it("permits back-to-back non-overlapping shifts", async () => {
    // Existing shift: 08:00-12:00, candidate shift: 12:00-16:00
    vi.mocked(prisma.shiftAssignment.findMany).mockResolvedValue([
      { startTime: "08:00", endTime: "12:00" },
    ] as never);

    vi.mocked(prisma.shiftAssignment.createMany).mockResolvedValue({
      count: 1,
    });

    const result = await bulkCreateShifts({
      tenantId,
      userId,
      workerIds: [worker1],
      projectId,
      shiftDate: "2026-11-01",
      startTime: "12:00",
      endTime: "16:00",
      hoursScheduled: 4,
      shiftType: "regular",
    });

    expect(prisma.shiftAssignment.createMany).toHaveBeenCalledTimes(1);
    expect(result.data.created).toBe(1);
  });

  describe("getProjectShifts pagination (Point 2.4)", () => {
    it("returns paginated results with default skip and take", async () => {
      const mockShifts = [{ id: "shift-1" }, { id: "shift-2" }];
      vi.mocked(prisma.shiftAssignment.findMany).mockResolvedValue(
        mockShifts as never,
      );
      vi.mocked(prisma.shiftAssignment.count).mockResolvedValue(45);

      const result = await getProjectShifts(projectId, tenantId, {
        page: 2,
        limit: 10,
      });

      expect(prisma.shiftAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            projectId,
            tenantId,
            deletedAt: null,
          },
          skip: 10,
          take: 10,
        }),
      );
      expect(prisma.shiftAssignment.count).toHaveBeenCalledWith({
        where: {
          projectId,
          tenantId,
          deletedAt: null,
        },
      });
      expect(result.data).toEqual(mockShifts);
      expect(result.pagination).toEqual({
        page: 2,
        limit: 10,
        total: 45,
        totalPages: 5,
      });
    });
  });

  describe("getWorkerShifts pagination (Point 2.4)", () => {
    it("returns paginated shifts for a worker", async () => {
      const mockShifts = [{ id: "shift-worker-1" }];
      vi.mocked(prisma.shiftAssignment.findMany).mockResolvedValue(
        mockShifts as never,
      );
      vi.mocked(prisma.shiftAssignment.count).mockResolvedValue(1);

      const result = await getWorkerShifts(worker1, tenantId, {
        page: 1,
        limit: 20,
      });

      expect(prisma.shiftAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            workerId: worker1,
            tenantId,
            deletedAt: null,
          },
          skip: 0,
          take: 20,
        }),
      );
      expect(result.data).toEqual(mockShifts);
      expect(result.pagination).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
    });
  });
});
