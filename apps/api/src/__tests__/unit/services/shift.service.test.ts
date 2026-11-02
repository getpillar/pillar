import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  bulkCreateShifts,
  getProjectShifts,
  getWorkerShifts,
  createShiftAssignment,
  updateShiftAssignment,
} from "@/modules/labor/services/shift.service.js";

vi.mock("@pillar/database", () => ({
  prisma: {
    shiftAssignment: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      createMany: vi.fn(),
      updateMany: vi.fn(),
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

  describe("createShiftAssignment type safety & explicit mapping (Point 2.5)", () => {
    it("creates shift assignment with explicit mapped attributes and defaults", async () => {
      vi.mocked(prisma.shiftAssignment.findFirst).mockResolvedValue(null);
      const createdShift = {
        id: "shift-single-1",
        tenantId,
        workerId: worker1,
        projectId,
        shiftDate: new Date("2026-11-05"),
        startTime: "07:00",
        endTime: "15:30",
        hoursScheduled: 8.5,
        shiftType: "regular",
        status: "scheduled",
        notes: null,
        taskDescription: "Drywall installation",
        createdBy: userId,
      };
      vi.mocked(prisma.shiftAssignment.create).mockResolvedValue(
        createdShift as never,
      );

      const result = await createShiftAssignment({
        tenantId,
        userId,
        workerId: worker1,
        projectId,
        shiftDate: "2026-11-05",
        startTime: "07:00",
        endTime: "15:30",
        taskDescription: "Drywall installation",
      });

      expect(prisma.shiftAssignment.findFirst).toHaveBeenCalledWith({
        where: {
          workerId: worker1,
          shiftDate: new Date("2026-11-05"),
          status: { notIn: ["cancelled"] },
        },
      });

      expect(prisma.shiftAssignment.create).toHaveBeenCalledWith({
        data: {
          tenantId,
          workerId: worker1,
          projectId,
          shiftDate: new Date("2026-11-05"),
          startTime: "07:00",
          endTime: "15:30",
          shiftType: "regular",
          status: "scheduled",
          notes: null,
          taskDescription: "Drywall installation",
          hoursScheduled: 8.5,
          createdBy: userId,
        },
        include: {
          worker: true,
          project: { select: { id: true, name: true } },
        },
      });

      expect(result).toEqual({ data: createdShift });
    });

    it("returns CONFLICT when an overlapping shift already exists for the worker", async () => {
      vi.mocked(prisma.shiftAssignment.findFirst).mockResolvedValue({
        id: "existing-shift",
        startTime: "08:00",
        endTime: "16:00",
      } as never);

      const result = await createShiftAssignment({
        tenantId,
        userId,
        workerId: worker1,
        projectId,
        shiftDate: "2026-11-05",
        startTime: "12:00",
        endTime: "18:00",
      });

      expect(result).toEqual({ error: "CONFLICT" });
      expect(prisma.shiftAssignment.create).not.toHaveBeenCalled();
    });
  });

  describe("updateShiftAssignment type safety (Point 2.6)", () => {
    const shiftId = "shift-edit-1";

    it("updates shift assignment with explicit mapped attributes and tenant scope", async () => {
      vi.mocked(prisma.shiftAssignment.updateMany).mockResolvedValue({
        count: 1,
      });
      const updatedShift = {
        id: shiftId,
        tenantId,
        workerId: worker1,
        projectId,
        startTime: "09:00",
        endTime: "17:30",
        status: "confirmed",
      };
      vi.mocked(prisma.shiftAssignment.findFirst).mockResolvedValue(
        updatedShift as never,
      );

      const result = await updateShiftAssignment(shiftId, tenantId, {
        startTime: "09:00",
        endTime: "17:30",
        status: "confirmed",
        hoursScheduled: 8.5,
      });

      expect(prisma.shiftAssignment.updateMany).toHaveBeenCalledWith({
        where: { id: shiftId, tenantId },
        data: {
          startTime: "09:00",
          endTime: "17:30",
          status: "confirmed",
          hoursScheduled: 8.5,
        },
      });

      expect(prisma.shiftAssignment.findFirst).toHaveBeenCalledWith({
        where: { id: shiftId, tenantId },
        include: {
          worker: true,
          project: { select: { id: true, name: true } },
        },
      });

      expect(result).toEqual({ data: updatedShift });
    });

    it("returns NOT_FOUND if shift assignment does not exist for the tenant", async () => {
      vi.mocked(prisma.shiftAssignment.updateMany).mockResolvedValue({
        count: 0,
      });

      const result = await updateShiftAssignment(shiftId, tenantId, {
        status: "cancelled",
      });

      expect(prisma.shiftAssignment.updateMany).toHaveBeenCalledWith({
        where: { id: shiftId, tenantId },
        data: {
          status: "cancelled",
        },
      });
      expect(prisma.shiftAssignment.findFirst).not.toHaveBeenCalled();
      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });
});
