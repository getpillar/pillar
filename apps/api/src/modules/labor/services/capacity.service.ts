import { prisma } from "@pillar/database";

export const getCapacitySummary = async (
  tenantId: string,
  query: {
    startDate: string;
    endDate: string;
    trade?: string;
    projectId?: string;
  },
) => {
  const startDate = new Date(query.startDate);
  const endDate = new Date(query.endDate);

  const workersWhere: Record<string, unknown> = { tenantId, isActive: true };
  if (query.trade) {
    workersWhere.trade = query.trade;
  }

  const workers = await prisma.worker.findMany({
    where: workersWhere,
  });

  const totalWorkers = workers.length;

  const shiftWhere: Record<string, unknown> = {
    tenantId,
    shiftDate: {
      gte: startDate,
      lte: endDate,
    },
    status: { notIn: ["cancelled"] },
  };

  if (query.projectId) {
    shiftWhere.projectId = query.projectId;
  }

  if (query.trade) {
    shiftWhere.workerId = { in: workers.map((w) => w.id) };
  }

  const shifts = await prisma.shiftAssignment.findMany({
    where: shiftWhere,
    include: {
      project: { select: { id: true, name: true } },
    },
  });

  const projectsMap = new Map<
    string,
    {
      projectId: string;
      projectName: string;
      workersAssigned: Set<string>;
      hoursScheduled: number;
    }
  >();
  let totalHoursScheduled = 0;

  for (const shift of shifts) {
    totalHoursScheduled += Number(shift.hoursScheduled);

    const projectId = shift.projectId;
    let projectData = projectsMap.get(projectId);
    if (!projectData) {
      projectData = {
        projectId,
        projectName: shift.project.name,
        workersAssigned: new Set<string>(),
        hoursScheduled: 0,
      };
      projectsMap.set(projectId, projectData);
    }

    projectData.workersAssigned.add(shift.workerId);
    projectData.hoursScheduled += Number(shift.hoursScheduled);
  }

  let totalHoursAvailable = 0;
  const msPerDay = 1000 * 60 * 60 * 24;
  const numDays =
    Math.ceil((endDate.getTime() - startDate.getTime()) / msPerDay) + 1;
  const numWorkDays = Math.max(0, numDays);

  for (const worker of workers) {
    totalHoursAvailable += (worker.maxHoursPerWeek / 5) * numWorkDays;
  }

  const summary = {
    date: `${query.startDate} to ${query.endDate}`,
    totalWorkers,
    totalHoursScheduled,
    totalHoursAvailable,
    projects: Array.from(projectsMap.values()).map((p) => ({
      ...p,
      workersAssigned: p.workersAssigned.size,
    })),
  };

  return { data: summary };
};

export const getBurnoutAlerts = async (tenantId: string) => {
  const today = new Date();
  const dayOfWeek = today.getDay() || 7;
  const monday = new Date(today);
  monday.setDate(today.getDate() - dayOfWeek + 1);
  monday.setHours(0, 0, 0, 0);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);

  const workers = await prisma.worker.findMany({
    where: { tenantId, isActive: true },
  });

  const shifts = await prisma.shiftAssignment.findMany({
    where: {
      tenantId,
      shiftDate: {
        gte: monday,
        lte: sunday,
      },
      status: { notIn: ["cancelled"] },
    },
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

  return { data: alerts };
};

export const getAvailability = async (
  tenantId: string,
  query: { date: string; trade?: string },
) => {
  if (!query.date) {
    return { error: "BAD_REQUEST" };
  }

  const shiftDate = new Date(query.date);
  const workersWhere: Record<string, unknown> = { tenantId, isActive: true };
  if (query.trade) {
    workersWhere.trade = query.trade;
  }

  const workers = await prisma.worker.findMany({
    where: workersWhere,
  });

  const shifts = await prisma.shiftAssignment.findMany({
    where: {
      tenantId,
      shiftDate,
      status: { notIn: ["cancelled"] },
    },
  });

  const workerShifts = new Map<string, Record<string, unknown>[]>();
  for (const shift of shifts) {
    if (!workerShifts.has(shift.workerId)) {
      workerShifts.set(shift.workerId, []);
    }
    workerShifts.get(shift.workerId)!.push(shift);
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

  return { data: availableWorkers };
};
