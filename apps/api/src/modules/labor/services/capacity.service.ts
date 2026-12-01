import { prisma, type Prisma } from "@pillar/database";
import { calculateCapacitySummary } from "@/modules/labor/domain/capacity.rules.js";
import { cacheService } from "@/plugins/cache.plugin.js";
import type { CapacityQuery } from "@pillar/shared";
import type { PaginationQuery } from "@/common/schemas/common.schema.js";
import type { AvailabilityQuery } from "@/modules/labor/schemas/labor.schema.js";

export const getCapacitySummary = async (
  tenantId: string,
  query: CapacityQuery,
) => {
  const queryHash = Buffer.from(JSON.stringify(query)).toString("base64");
  const cacheKey = `tenant:${tenantId}:labor:capacity_summary:${queryHash}`;
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return { data: cached as Record<string, unknown> };
  }

  const startDate = new Date(query.startDate);
  const endDate = new Date(query.endDate);

  const workersWhere: Prisma.WorkerWhereInput = {
    tenantId,
    isActive: true,
    deletedAt: null,
  };
  if (query.trade) {
    workersWhere.trade = query.trade;
  }

  const shiftWhere: Prisma.ShiftAssignmentWhereInput = {
    tenantId,
    shiftDate: {
      gte: startDate,
      lte: endDate,
    },
    status: { notIn: ["cancelled"] },
    deletedAt: null,
  };

  if (query.projectId) {
    shiftWhere.projectId = query.projectId;
  }

  if (query.trade) {
    shiftWhere.worker = {
      is: workersWhere,
    };
  }

  const [workerAgg, groupedShifts] = await Promise.all([
    prisma.worker.aggregate({
      where: workersWhere,
      _count: { _all: true },
      _sum: { maxHoursPerWeek: true },
    }),
    prisma.shiftAssignment.groupBy({
      by: ["projectId", "workerId"],
      where: shiftWhere,
      _sum: { hoursScheduled: true },
    }),
  ]);

  const projectIds = Array.from(
    new Set(groupedShifts.map((shift) => shift.projectId)),
  );
  const projects =
    projectIds.length > 0
      ? await prisma.project.findMany({
          where: { id: { in: projectIds }, tenantId, deletedAt: null },
          select: { id: true, name: true },
          take: projectIds.length,
        })
      : [];
  const projectNameById = new Map(projects.map((p) => [p.id, p.name]));

  const result = calculateCapacitySummary({
    startDate,
    endDate,
    workerAggregate: {
      count: workerAgg._count._all,
      totalMaxHoursPerWeek: Number(workerAgg._sum.maxHoursPerWeek ?? 0),
    },
    shifts: groupedShifts.map((s) => ({
      projectId: s.projectId,
      projectName: projectNameById.get(s.projectId) ?? "Unknown Project",
      workerId: s.workerId,
      hoursScheduled: Number(s._sum.hoursScheduled ?? 0),
    })),
  });

  const summary = {
    date: `${query.startDate} to ${query.endDate}`,
    ...result,
  };

  await cacheService.set(cacheKey, summary, 60);

  return { data: summary };
};

export const getBurnoutAlerts = async (
  tenantId: string,
  params: Partial<PaginationQuery> = {},
) => {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 20));
  const skip = (page - 1) * limit;

  const today = new Date();
  const dayOfWeek = today.getDay() || 7;
  const monday = new Date(today);
  monday.setDate(today.getDate() - dayOfWeek + 1);
  monday.setHours(0, 0, 0, 0);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);

  const workersWhere: Prisma.WorkerWhereInput = {
    tenantId,
    isActive: true,
    deletedAt: null,
  };

  const workers = await prisma.worker.findMany({
    where: workersWhere,
  });

  const shiftWhere: Prisma.ShiftAssignmentWhereInput = {
    tenantId,
    shiftDate: {
      gte: monday,
      lte: sunday,
    },
    status: { notIn: ["cancelled"] },
    deletedAt: null,
  };

  const shifts = await prisma.shiftAssignment.findMany({
    where: shiftWhere,
  });

  const workerHours = new Map<string, number>();
  for (const shift of shifts) {
    const current = workerHours.get(shift.workerId) || 0;
    workerHours.set(shift.workerId, current + Number(shift.hoursScheduled));
  }

  const alerts = [];

  for (const worker of workers) {
    const scheduledHours = workerHours.get(worker.id) || 0;
    const utilization = (scheduledHours / worker.maxHoursPerWeek) * 100;

    if (utilization >= 80) {
      alerts.push({
        workerId: worker.id,
        workerName: worker.name,
        role: worker.role,
        maxHoursPerWeek: worker.maxHoursPerWeek,
        scheduledHours,
        utilizationPercentage: Math.round(utilization),
        status: utilization >= 100 ? "critical" : "warning",
      });
    }
  }

  alerts.sort((a, b) => b.utilizationPercentage - a.utilizationPercentage);

  const total = alerts.length;
  const paginatedAlerts = alerts.slice(skip, skip + limit);

  return {
    data: paginatedAlerts,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};

export const getAvailability = async (
  tenantId: string,
  query: Partial<AvailabilityQuery> & { date: string },
) => {
  if (!query.date) {
    return { error: "BAD_REQUEST" as const };
  }

  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 20));
  const skip = (page - 1) * limit;

  const shiftDate = new Date(query.date);
  const workersWhere: Prisma.WorkerWhereInput = {
    tenantId,
    isActive: true,
    deletedAt: null,
  };
  if (query.trade) {
    workersWhere.trade = query.trade;
  }

  const [workers, total] = await Promise.all([
    prisma.worker.findMany({
      where: workersWhere,
      skip,
      take: limit,
      orderBy: [{ name: "asc" }],
    }),
    prisma.worker.count({
      where: workersWhere,
    }),
  ]);

  const workerIds = workers.map((w) => w.id);

  const shiftWhere: Prisma.ShiftAssignmentWhereInput = {
    tenantId,
    shiftDate,
    workerId: { in: workerIds },
    status: { notIn: ["cancelled"] },
    deletedAt: null,
  };

  const shifts =
    workerIds.length > 0
      ? await prisma.shiftAssignment.findMany({
          where: shiftWhere,
        })
      : [];

  const workerShifts = new Map<string, typeof shifts>();
  for (const shift of shifts) {
    const current = workerShifts.get(shift.workerId) || [];
    current.push(shift);
    workerShifts.set(shift.workerId, current);
  }

  const availableWorkers = workers.map((worker) => {
    const dayShifts = workerShifts.get(worker.id) || [];
    const scheduledHours = dayShifts.reduce(
      (acc, shift) => acc + Number(shift.hoursScheduled),
      0,
    );
    return {
      id: worker.id,
      name: worker.name,
      role: worker.role,
      trade: worker.trade,
      scheduledHours,
      maxHoursPerDay: worker.maxHoursPerWeek / 5,
      shifts: dayShifts.map((s) => ({
        startTime: s.startTime,
        endTime: s.endTime,
        projectId: s.projectId,
      })),
    };
  });

  return {
    data: availableWorkers,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
};
