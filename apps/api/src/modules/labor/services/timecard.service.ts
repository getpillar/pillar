import { prisma, type Prisma } from "@pillar/database";
import { isWithinGeofence } from "@/modules/labor/domain/geofence.rules.js";
import type { ProjectTimecardsQuery } from "@/modules/labor/schemas/labor.schema.js";

export const clockIn = async (params: {
  tenantId: string;
  projectId: string;
  workerId: string;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  entryType?: string;
  clockIn?: string;
  location?: string;
}) => {
  const {
    tenantId,
    projectId,
    workerId,
    latitude,
    longitude,
    accuracy,
    entryType = "regular",
    clockIn: customClockIn,
  } = params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  let withinFence = false;
  if (
    latitude !== undefined &&
    longitude !== undefined &&
    project.latitude &&
    project.longitude
  ) {
    withinFence = isWithinGeofence(
      latitude,
      longitude,
      project.latitude,
      project.longitude,
      project.geofenceRadius,
    );
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let timecard = await prisma.timecard.findFirst({
    where: {
      tenantId,
      workerId,
      projectId,
      cardDate: today,
    },
  });

  if (!timecard) {
    timecard = await prisma.timecard.create({
      data: {
        tenantId,
        workerId,
        projectId,
        cardDate: today,
      },
    });
  }

  const existingEntry = await prisma.timecardEntry.findFirst({
    where: {
      timecardId: timecard.id,
      clockOutAt: null,
    },
  });

  if (existingEntry) {
    return { error: "BAD_REQUEST" };
  }

  const clockInAt = customClockIn ? new Date(customClockIn) : new Date();

  const entry = await prisma.timecardEntry.create({
    data: {
      timecardId: timecard.id,
      tenantId,
      clockInAt,
      clockInLat: latitude !== undefined ? latitude : 0,
      clockInLng: longitude !== undefined ? longitude : 0,
      clockInAccuracy: accuracy,
      clockInWithinFence: withinFence,
      entryType,
    },
  });

  return {
    data: {
      id: entry.id,
      timecardId: timecard.id,
      workerId: timecard.workerId,
      projectId: timecard.projectId,
      clockIn: entry.clockInAt.toISOString(),
      clockInAt: entry.clockInAt,
      timecard,
      entry,
    },
  };
};

export const clockOut = async (params: {
  entryId: string;
  tenantId: string;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  notes?: string;
  clockOut?: string;
  summaryNotes?: string;
}) => {
  const {
    entryId,
    tenantId,
    latitude,
    longitude,
    accuracy,
    notes: directNotes,
    clockOut: customClockOut,
    summaryNotes,
  } = params;

  const notes = directNotes || summaryNotes;

  const entry = await prisma.timecardEntry.findFirst({
    where: {
      id: entryId,
      tenantId,
      timecard: { tenantId },
      deletedAt: null,
    },
    include: { timecard: { include: { project: true } } },
  });

  if (!entry) {
    return { error: "NOT_FOUND" };
  }

  if (entry.clockOutAt) {
    return { error: "BAD_REQUEST" };
  }

  let withinFence = false;
  const project = entry.timecard.project;
  if (
    latitude !== undefined &&
    longitude !== undefined &&
    project.latitude &&
    project.longitude
  ) {
    withinFence = isWithinGeofence(
      latitude,
      longitude,
      project.latitude,
      project.longitude,
      project.geofenceRadius,
    );
  }

  const clockOutAt = customClockOut ? new Date(customClockOut) : new Date();
  const hoursWorked =
    (clockOutAt.getTime() - entry.clockInAt.getTime()) / (1000 * 60 * 60);

  const updatedEntry = await prisma.timecardEntry.update({
    where: { id: entryId },
    data: {
      clockOutAt,
      clockOutLat: latitude !== undefined ? latitude : 0,
      clockOutLng: longitude !== undefined ? longitude : 0,
      clockOutAccuracy: accuracy,
      clockOutWithinFence: withinFence,
      hoursWorked: hoursWorked > 0 ? hoursWorked : 0,
      notes,
    },
  });

  const allEntries = await prisma.timecardEntry.findMany({
    where: {
      timecardId: entry.timecardId,
      tenantId,
      clockOutAt: { not: null },
      deletedAt: null,
    },
  });

  let totalRegular = 0;
  let totalOvertime = 0;
  for (const e of allEntries) {
    if (e.entryType === "overtime") {
      totalOvertime += Number(e.hoursWorked || 0);
    } else {
      totalRegular += Number(e.hoursWorked || 0);
    }
  }

  await prisma.timecard.update({
    where: { id: entry.timecardId },
    data: {
      totalRegularHours: totalRegular,
      totalOvertimeHours: totalOvertime,
      totalHours: totalRegular + totalOvertime,
    },
  });

  return {
    data: {
      ...updatedEntry,
      clockOut: updatedEntry.clockOutAt?.toISOString(),
      clockOutAt: updatedEntry.clockOutAt,
    },
  };
};

export const getProjectTimecards = async (
  projectId: string,
  tenantId: string,
  query: Partial<ProjectTimecardsQuery> = {},
) => {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 20));
  const skip = (page - 1) * limit;

  const where: Prisma.TimecardWhereInput = {
    projectId,
    tenantId,
    deletedAt: null,
  };

  if (query.status) {
    where.status = query.status;
  }

  if (query.workerId) {
    where.workerId = query.workerId;
  }

  const [timecards, total] = await Promise.all([
    prisma.timecard.findMany({
      where,
      include: {
        worker: true,
        entries: { orderBy: { clockInAt: "asc" }, where: { deletedAt: null } },
      },
      orderBy: { cardDate: "desc" },
      skip,
      take: limit,
    }),
    prisma.timecard.count({ where }),
  ]);

  return {
    data: timecards,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getWeeklySummary = async (
  tenantId: string,
  query: { projectId?: string },
) => {
  const today = new Date();
  const weekAgo = new Date(today);
  weekAgo.setDate(today.getDate() - 7);
  weekAgo.setHours(0, 0, 0, 0);

  const timecards = await prisma.timecard.findMany({
    where: {
      tenantId,
      projectId: query.projectId ? query.projectId : undefined,
      cardDate: { gte: weekAgo },
    },
    include: { worker: true },
  });

  const summaryMap = new Map<string, Record<string, unknown>>();
  for (const tc of timecards) {
    if (!summaryMap.has(tc.workerId)) {
      summaryMap.set(tc.workerId, {
        workerId: tc.workerId,
        workerName: tc.worker.name,
        totalHours: 0,
        days: {},
      });
    }

    const sum = summaryMap.get(tc.workerId);
    if (sum) {
      const dateStr = tc.cardDate.toISOString().split("T")[0] ?? "";
      const daysRecord = sum.days as Record<string, number>;
      // eslint-disable-next-line security/detect-object-injection
      daysRecord[dateStr] = (daysRecord[dateStr] || 0) + Number(tc.totalHours);
      sum.totalHours = (sum.totalHours as number) + Number(tc.totalHours);
    }
  }

  return { data: Array.from(summaryMap.values()) };
};
