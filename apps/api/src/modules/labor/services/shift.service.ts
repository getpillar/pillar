import type { z } from "zod";
import { prisma, type Prisma } from "@pillar/database";
import {
  createShiftAssignmentSchema,
  type BulkCreateShiftInput,
  type UpdateShiftAssignmentInput,
} from "@pillar/shared";
import type { ShiftDateQuery } from "@/modules/labor/schemas/labor.schema.js";

export type CreateShiftAssignmentServiceInput = z.input<
  typeof createShiftAssignmentSchema
> & {
  tenantId: string;
  userId: string;
};

function timesOverlap(
  start1: string,
  end1: string,
  start2: string,
  end2: string,
) {
  return start1 < end2 && end1 > start2;
}

export const getProjectShifts = async (
  projectId: string,
  tenantId: string,
  params: Partial<ShiftDateQuery> = {},
) => {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 20));
  const skip = (page - 1) * limit;

  const where: Prisma.ShiftAssignmentWhereInput = {
    projectId,
    tenantId,
    deletedAt: null,
  };

  if (params.startDate || params.endDate) {
    const dateFilter: Prisma.DateTimeFilter = {};
    if (params.startDate) dateFilter.gte = new Date(params.startDate);
    if (params.endDate) dateFilter.lte = new Date(params.endDate);
    where.shiftDate = dateFilter;
  }

  const [shifts, total] = await Promise.all([
    prisma.shiftAssignment.findMany({
      where,
      include: {
        worker: {
          select: {
            id: true,
            name: true,
            role: true,
            trade: true,
          },
        },
      },
      orderBy: [{ shiftDate: "asc" }, { startTime: "asc" }],
      skip,
      take: limit,
    }),
    prisma.shiftAssignment.count({ where }),
  ]);

  return {
    data: shifts,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getWorkerShifts = async (
  workerId: string,
  tenantId: string,
  params: Partial<ShiftDateQuery> = {},
) => {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 20));
  const skip = (page - 1) * limit;

  const where: Prisma.ShiftAssignmentWhereInput = {
    workerId,
    tenantId,
    deletedAt: null,
  };

  if (params.startDate || params.endDate) {
    const dateFilter: Prisma.DateTimeFilter = {};
    if (params.startDate) dateFilter.gte = new Date(params.startDate);
    if (params.endDate) dateFilter.lte = new Date(params.endDate);
    where.shiftDate = dateFilter;
  }

  const [shifts, total] = await Promise.all([
    prisma.shiftAssignment.findMany({
      where,
      include: {
        project: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: [{ shiftDate: "asc" }, { startTime: "asc" }],
      skip,
      take: limit,
    }),
    prisma.shiftAssignment.count({ where }),
  ]);

  return {
    data: shifts,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const createShiftAssignment = async (
  params: CreateShiftAssignmentServiceInput,
) => {
  const {
    tenantId,
    userId,
    workerId,
    projectId,
    shiftDate,
    startTime,
    endTime,
    shiftType,
    status,
    notes,
    role,
    taskDescription: rawTaskDescription,
  } = params;

  const existingWhere: Prisma.ShiftAssignmentWhereInput = {
    tenantId,
    workerId,
    shiftDate: new Date(shiftDate),
    status: { notIn: ["cancelled"] },
    deletedAt: null,
  };

  const existing = await prisma.shiftAssignment.findFirst({
    where: existingWhere,
  });

  if (existing) {
    if (
      timesOverlap(existing.startTime, existing.endTime, startTime, endTime)
    ) {
      return { error: "CONFLICT" };
    }
  }

  let hoursScheduled = Number(params.hoursScheduled || 0);
  if (!hoursScheduled && startTime && endTime) {
    const [startH, startM] = startTime.split(":").map(Number);
    const [endH, endM] = endTime.split(":").map(Number);
    if (
      startH !== undefined &&
      startM !== undefined &&
      endH !== undefined &&
      endM !== undefined
    ) {
      hoursScheduled = Math.max(
        0.5,
        (endH * 60 + endM - (startH * 60 + startM)) / 60,
      );
    }
  }
  if (!hoursScheduled) {
    hoursScheduled = 8;
  }

  const taskDescription = rawTaskDescription || role;

  const shift = await prisma.shiftAssignment.create({
    data: {
      tenantId,
      workerId,
      projectId,
      shiftDate: new Date(shiftDate),
      startTime,
      endTime,
      shiftType: shiftType ?? "regular",
      status: status ?? "scheduled",
      notes: notes ?? null,
      taskDescription: taskDescription ?? null,
      hoursScheduled,
      createdBy: userId,
    },
    include: {
      worker: true,
      project: { select: { id: true, name: true } },
    },
  });

  return { data: shift };
};

export const updateShiftAssignment = async (
  id: string,
  tenantId: string,
  data: UpdateShiftAssignmentInput,
) => {
  const prismaData: Prisma.ShiftAssignmentUncheckedUpdateManyInput = {};

  if (data.workerId !== undefined) prismaData.workerId = data.workerId;
  if (data.projectId !== undefined) prismaData.projectId = data.projectId;
  if (data.shiftDate !== undefined) {
    prismaData.shiftDate = new Date(data.shiftDate);
  }
  if (data.startTime !== undefined) prismaData.startTime = data.startTime;
  if (data.endTime !== undefined) prismaData.endTime = data.endTime;
  if (data.hoursScheduled !== undefined) {
    prismaData.hoursScheduled = data.hoursScheduled;
  }
  if (data.shiftType !== undefined) prismaData.shiftType = data.shiftType;
  if (data.status !== undefined) prismaData.status = data.status;
  if (data.hoursActual !== undefined) prismaData.hoursActual = data.hoursActual;
  if (data.notes !== undefined) prismaData.notes = data.notes ?? null;

  const taskDescription = data.taskDescription || data.role;
  if (taskDescription !== undefined) {
    prismaData.taskDescription = taskDescription;
  }

  const where: Prisma.ShiftAssignmentWhereInput = {
    id,
    tenantId,
    deletedAt: null,
  };

  const result = await prisma.shiftAssignment.updateMany({
    where,
    data: prismaData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.shiftAssignment.findFirst({
    where,
    include: {
      worker: true,
      project: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const deleteShiftAssignment = async (id: string, tenantId: string) => {
  const where: Prisma.ShiftAssignmentWhereInput = {
    id,
    tenantId,
    deletedAt: null,
  };

  const result = await prisma.shiftAssignment.updateMany({
    where,
    data: {
      status: "cancelled",
      deletedAt: new Date(),
    },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export type BulkCreateShiftsParams = Omit<
  BulkCreateShiftInput,
  "shiftType" | "hoursScheduled"
> & {
  tenantId: string;
  userId: string;
  shiftType?: string;
  hoursScheduled?: number;
  notes?: string;
};

export const bulkCreateShifts = async (params: BulkCreateShiftsParams) => {
  const {
    tenantId,
    userId,
    workerIds,
    projectId,
    shiftDate,
    startTime,
    endTime,
    hoursScheduled,
    shiftType = "regular",
    taskDescription,
    notes,
  } = params;

  let calculatedHours = Number(hoursScheduled || 0);
  if (!calculatedHours && startTime && endTime) {
    const [startH, startM] = startTime.split(":").map(Number);
    const [endH, endM] = endTime.split(":").map(Number);
    if (
      startH !== undefined &&
      startM !== undefined &&
      endH !== undefined &&
      endM !== undefined
    ) {
      calculatedHours = Math.max(
        0.5,
        (endH * 60 + endM - (startH * 60 + startM)) / 60,
      );
    }
  }
  if (!calculatedHours) {
    calculatedHours = 8;
  }

  const shiftsToCreate: Array<{
    tenantId: string;
    workerId: string;
    projectId: string;
    shiftDate: Date;
    startTime: string;
    endTime: string;
    hoursScheduled: number;
    shiftType: string;
    taskDescription: string | null;
    status: string;
    notes: string | null;
    createdBy: string;
  }> = [];

  for (const workerId of workerIds) {
    const existingWhere: Prisma.ShiftAssignmentWhereInput = {
      tenantId,
      workerId,
      shiftDate: new Date(shiftDate),
      status: { notIn: ["cancelled"] },
      deletedAt: null,
    };

    const existingShifts = await prisma.shiftAssignment.findMany({
      where: existingWhere,
      select: {
        startTime: true,
        endTime: true,
      },
    });

    const hasConflict = existingShifts.some((existing) =>
      timesOverlap(existing.startTime, existing.endTime, startTime, endTime),
    );

    if (!hasConflict) {
      shiftsToCreate.push({
        tenantId,
        workerId,
        projectId,
        shiftDate: new Date(shiftDate),
        startTime,
        endTime,
        hoursScheduled: calculatedHours,
        shiftType: shiftType || "regular",
        taskDescription: taskDescription || null,
        status: "scheduled",
        notes: notes || null,
        createdBy: userId,
      });
    }
  }

  if (shiftsToCreate.length > 0) {
    await prisma.shiftAssignment.createMany({
      data: shiftsToCreate,
    });
  }

  return {
    data: { created: shiftsToCreate.length, requested: workerIds.length },
  };
};
