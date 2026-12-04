import { prisma, Prisma } from "@pillar/database";
import type { TimecardSummary } from "@pillar/shared";
import { isWithinGeofence } from "@/modules/labor/domain/geofence.rules.js";
import {
  resolveProjectTimezone,
  getProjectDateBoundary,
  getProjectDateRange,
  isValidIanaTimezone,
} from "@/modules/labor/domain/timezone.rules.js";
import type { ProjectTimecardsQuery } from "@/modules/labor/schemas/labor.schema.js";
import {
  resolveRestrictedProjectIds,
  resolveScopedProjectFilter,
  type ProjectAccessScope,
} from "@/plugins/rbac.plugin.js";

export type ClockInResult =
  | {
      error: "NOT_FOUND" | "BAD_REQUEST";
      data?: never;
    }
  | {
      error?: never;
      data: {
        id: string;
        timecardId: string;
        workerId: string;
        projectId: string;
        clockIn: string;
        clockInAt: Date;
        timecard: unknown;
        entry: unknown;
      };
    };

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
  timezone?: string;
}): Promise<ClockInResult> => {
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

  const clockInAt = customClockIn ? new Date(customClockIn) : new Date();

  // Resolve project timezone (respecting explicit param, project.timezone, state mapping, or UTC)
  const effectiveTimezone =
    params.timezone && isValidIanaTimezone(params.timezone)
      ? params.timezone
      : resolveProjectTimezone(project);

  // Derive midnight UTC Date representing the local calendar day for the clock-in timestamp
  const cardDate = getProjectDateBoundary(clockInAt, effectiveTimezone);

  return await prisma.$transaction(async (tx) => {
    // 1. Resolve or safely create timecard for today (guarded against concurrent insertion)
    let timecard = await tx.timecard.findFirst({
      where: {
        tenantId,
        workerId,
        projectId,
        cardDate,
        deletedAt: null,
      },
    });

    if (!timecard) {
      try {
        timecard = await tx.timecard.create({
          data: {
            tenantId,
            workerId,
            projectId,
            cardDate,
          },
        });
      } catch (err: unknown) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002"
        ) {
          timecard = await tx.timecard.findFirst({
            where: {
              tenantId,
              workerId,
              projectId,
              cardDate,
              deletedAt: null,
            },
          });
          if (!timecard) throw err;
        } else {
          throw err;
        }
      }
    }

    // 2. Active entry check (first layer of defense)
    const existingEntry = await tx.timecardEntry.findFirst({
      where: {
        timecardId: timecard.id,
        tenantId,
        clockOutAt: null,
        deletedAt: null,
      },
    });

    if (existingEntry) {
      return { error: "BAD_REQUEST" as const };
    }

    // 3. Insert active clock-in entry (second layer of defense via PostgreSQL partial unique index)
    try {
      const entry = await tx.timecardEntry.create({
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
    } catch (err: unknown) {
      // Catch duplicate key violation from PostgreSQL partial unique index
      // ("timecard_entries_active_clock_in_idx" on timecardId where clockOutAt IS NULL)
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        return { error: "BAD_REQUEST" as const };
      }
      throw err;
    }
  });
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
  accessScope?: ProjectAccessScope,
) => {
  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );
  const projectFilter = resolveScopedProjectFilter(
    query.projectId,
    allowedProjectIds,
  );

  let timezone = "UTC";
  if (
    query.projectId &&
    (allowedProjectIds === undefined ||
      allowedProjectIds.includes(query.projectId))
  ) {
    const project = await prisma.project.findFirst({
      where: { id: query.projectId, tenantId },
      select: { timezone: true, state: true },
    });
    if (project) {
      timezone = resolveProjectTimezone(project);
    }
  }

  const { start: weekAgo } = getProjectDateRange(7, timezone);

  const where: Prisma.TimecardWhereInput = {
    tenantId,
    deletedAt: null,
    cardDate: { gte: weekAgo },
  };

  if (projectFilter !== undefined) {
    where.projectId = projectFilter;
  }

  const timecards = await prisma.timecard.findMany({
    where,
    include: { worker: true },
  });

  const summaryMap = new Map<string, TimecardSummary>();
  for (const tc of timecards) {
    let sum = summaryMap.get(tc.workerId);
    if (!sum) {
      sum = {
        workerId: tc.workerId,
        workerName: tc.worker.name,
        totalHours: 0,
        days: {},
      };
      summaryMap.set(tc.workerId, sum);
    }

    const dateStr = tc.cardDate.toISOString().split("T")[0] ?? "";
    const hours = Number(tc.totalHours);
    // eslint-disable-next-line security/detect-object-injection
    sum.days[dateStr] = (sum.days[dateStr] || 0) + hours;
    sum.totalHours += hours;
  }

  return { data: Array.from(summaryMap.values()) };
};
