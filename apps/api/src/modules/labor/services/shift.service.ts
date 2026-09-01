import { prisma } from "@pillar/database";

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
  params: { startDate?: string; endDate?: string },
) => {
  const where: Record<string, unknown> = { projectId, tenantId };

  if (params.startDate || params.endDate) {
    const dateFilter: Record<string, Date> = {};
    if (params.startDate) dateFilter.gte = new Date(params.startDate);
    if (params.endDate) dateFilter.lte = new Date(params.endDate);
    where.shiftDate = dateFilter;
  }

  const shifts = await prisma.shiftAssignment.findMany({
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
    take: 50,
  });

  return { data: shifts };
};

export const getWorkerShifts = async (
  workerId: string,
  tenantId: string,
  params: { startDate?: string; endDate?: string },
) => {
  const where: Record<string, unknown> = { workerId, tenantId };

  if (params.startDate || params.endDate) {
    const dateFilter: Record<string, Date> = {};
    if (params.startDate) dateFilter.gte = new Date(params.startDate);
    if (params.endDate) dateFilter.lte = new Date(params.endDate);
    where.shiftDate = dateFilter;
  }

  const shifts = await prisma.shiftAssignment.findMany({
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
    take: 50,
  });

  return { data: shifts };
};

export const createShiftAssignment = async (params: {
  tenantId: string;
  userId: string;
  workerId: string;
  projectId: string;
  shiftDate: string;
  startTime: string;
  endTime: string;
  [key: string]: unknown;
}) => {
  const {
    tenantId,
    userId,
    workerId,
    projectId,
    shiftDate,
    startTime,
    endTime,
    ...rest
  } = params;

  const existing = await prisma.shiftAssignment.findFirst({
    where: {
      workerId,
      shiftDate: new Date(shiftDate),
      status: { notIn: ["cancelled"] },
    },
  });

  if (existing) {
    if (
      timesOverlap(existing.startTime, existing.endTime, startTime, endTime)
    ) {
      return { error: "CONFLICT" };
    }
  }

  let hoursScheduled = Number(rest.hoursScheduled || 0);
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

  const taskDescription =
    (rest.taskDescription as string | undefined) ||
    (rest.role as string | undefined);

  const shift = await prisma.shiftAssignment.create({
    data: {
      tenantId,
      workerId,
      projectId,
      shiftDate: new Date(shiftDate),
      startTime,
      endTime,
      shiftType: (rest.shiftType as string) || "regular",
      status: (rest.status as string) || "scheduled",
      notes: rest.notes as string | undefined,
      taskDescription,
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
  data: Record<string, unknown>,
) => {
  const updateData: Record<string, unknown> = { ...data };
  if (typeof data.shiftDate === "string") {
    updateData.shiftDate = new Date(data.shiftDate);
  }

  const result = await prisma.shiftAssignment.updateMany({
    where: { id, tenantId },
    data: updateData,
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  const updated = await prisma.shiftAssignment.findFirst({
    where: { id },
    include: {
      worker: true,
      project: { select: { id: true, name: true } },
    },
  });

  return { data: updated };
};

export const deleteShiftAssignment = async (id: string, tenantId: string) => {
  const result = await prisma.shiftAssignment.updateMany({
    where: { id, tenantId },
    data: { status: "cancelled" },
  });

  if (result.count === 0) {
    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const bulkCreateShifts = async (params: {
  tenantId: string;
  userId: string;
  workerIds: string[];
  projectId: string;
  shiftDate: string;
  startTime: string;
  endTime: string;
  [key: string]: unknown;
}) => {
  const {
    tenantId,
    userId,
    workerIds,
    projectId,
    shiftDate,
    startTime,
    endTime,
    ...rest
  } = params;
  const shiftsToCreate = [];

  for (const workerId of workerIds) {
    const existing = await prisma.shiftAssignment.findFirst({
      where: {
        workerId,
        shiftDate: new Date(shiftDate),
        status: { notIn: ["cancelled"] },
      },
    });

    let skip = false;
    if (existing) {
      if (
        timesOverlap(existing.startTime, existing.endTime, startTime, endTime)
      ) {
        skip = true;
      }
    }

    if (!skip) {
      shiftsToCreate.push({
        tenantId,
        workerId,
        projectId,
        shiftDate: new Date(shiftDate),
        startTime,
        endTime,
        ...rest,
        hoursScheduled: Number(rest.hoursScheduled || 0),
        createdBy: userId,
        status: "scheduled",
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
