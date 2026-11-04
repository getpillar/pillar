import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  bulkCreateShifts,
  getProjectShifts,
  getWorkerShifts,
  createShiftAssignment,
  updateShiftAssignment,
  deleteShiftAssignment,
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

  describe("getProjectShifts pagination", () => {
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

    it("applies startDate and endDate to Prisma.ShiftAssignmentWhereInput", async () => {
      vi.mocked(prisma.shiftAssignment.findMany).mockResolvedValue([]);
      vi.mocked(prisma.shiftAssignment.count).mockResolvedValue(0);

      await getProjectShifts(projectId, tenantId, {
        startDate: "2026-11-01",
        endDate: "2026-11-30",
      });

      const expectedWhere = {
        projectId,
        tenantId,
        deletedAt: null,
        shiftDate: {
          gte: new Date("2026-11-01"),
          lte: new Date("2026-11-30"),
        },
      };

      expect(prisma.shiftAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expectedWhere,
        }),
      );
      expect(prisma.shiftAssignment.count).toHaveBeenCalledWith({
        where: expectedWhere,
      });
    });
  });

  describe("getWorkerShifts pagination & date filters", () => {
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

    it("applies date filters to Prisma.ShiftAssignmentWhereInput for worker shifts (Point 2.8)", async () => {
      vi.mocked(prisma.shiftAssignment.findMany).mockResolvedValue([]);
      vi.mocked(prisma.shiftAssignment.count).mockResolvedValue(0);

      await getWorkerShifts(worker1, tenantId, {
        startDate: "2026-11-10",
      });

      const expectedWhere = {
        workerId: worker1,
        tenantId,
        deletedAt: null,
        shiftDate: {
          gte: new Date("2026-11-10"),
        },
      };

      expect(prisma.shiftAssignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expectedWhere,
        }),
      );
      expect(prisma.shiftAssignment.count).toHaveBeenCalledWith({
        where: expectedWhere,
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
          tenantId,
          workerId: worker1,
          shiftDate: new Date("2026-11-05"),
          status: { notIn: ["cancelled"] },
          deletedAt: null,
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
        where: { id: shiftId, tenantId, deletedAt: null },
        data: {
          startTime: "09:00",
          endTime: "17:30",
          status: "confirmed",
          hoursScheduled: 8.5,
        },
      });

      expect(prisma.shiftAssignment.findFirst).toHaveBeenCalledWith({
        where: { id: shiftId, tenantId, deletedAt: null },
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
        where: { id: shiftId, tenantId, deletedAt: null },
        data: {
          status: "cancelled",
        },
      });
      expect(prisma.shiftAssignment.findFirst).not.toHaveBeenCalled();
      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });

  describe("deleteShiftAssignment soft-delete & tenant isolation", () => {
    const shiftId = "shift-del-1";

    it("soft-deletes shift assignment with tenant scope and cancellation status", async () => {
      vi.mocked(prisma.shiftAssignment.updateMany).mockResolvedValue({
        count: 1,
      });

      const result = await deleteShiftAssignment(shiftId, tenantId);

      expect(prisma.shiftAssignment.updateMany).toHaveBeenCalledWith({
        where: { id: shiftId, tenantId, deletedAt: null },
        data: {
          status: "cancelled",
          deletedAt: expect.any(Date),
        },
      });
      expect(result).toEqual({ data: true });
    });

    it("returns NOT_FOUND if shift does not exist or was already deleted", async () => {
      vi.mocked(prisma.shiftAssignment.updateMany).mockResolvedValue({
        count: 0,
      });

      const result = await deleteShiftAssignment(shiftId, tenantId);

      expect(prisma.shiftAssignment.updateMany).toHaveBeenCalledWith({
        where: { id: shiftId, tenantId, deletedAt: null },
        data: {
          status: "cancelled",
          deletedAt: expect.any(Date),
        },
      });
      expect(result).toEqual({ error: "NOT_FOUND" });
    });
  });
});
