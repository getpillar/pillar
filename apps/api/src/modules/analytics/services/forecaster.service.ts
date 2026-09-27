import { prisma } from "@pillar/database";
import { cacheService } from "@/plugins/cache.plugin.js";
import { calculateProjectForecast } from "@/modules/analytics/domain/forecaster.rules.js";

export const generateProjectForecast = async (
  projectId: string,
  tenantId: string,
) => {
  // Fetch Project Details
  const project = await prisma.project.findUnique({
    where: { id: projectId, tenantId },
    select: { startDate: true, estimatedEnd: true, budget: true },
  });

  if (!project || !project.estimatedEnd || !project.startDate) {
    throw new Error(
      "Project must have a start and estimated end date to forecast.",
    );
  }

  const now = new Date();

  // Fetch Signals concurrently (DB-3: eliminate sequential query round trips)
  const [
    tasks,
    completedTasks,
    openRfis,
    weatherDelays,
    expenses,
    changeOrders,
  ] = await Promise.all([
    // Task total velocity
    prisma.task.aggregate({
      where: { projectId, tenantId, deletedAt: null },
      _count: { _all: true },
    }),
    // Task completed velocity
    prisma.task.aggregate({
      where: { projectId, tenantId, status: "completed", deletedAt: null },
      _count: { _all: true },
    }),
    // Open RFIs
    prisma.rFI.count({
      where: {
        projectId,
        tenantId,
        deletedAt: null,
        status: { notIn: ["closed", "void", "answered"] },
      },
    }),
    // Weather Delays
    prisma.weatherDelay.aggregate({
      where: { projectId, tenantId, deletedAt: null },
      _sum: { hoursLost: true },
    }),
    // Financials: Expenses
    prisma.expense.aggregate({
      where: {
        projectId,
        tenantId,
        deletedAt: null,
        status: { not: "rejected" },
      },
      _sum: { amount: true },
    }),
    // Financials: Approved Change Orders
    prisma.changeOrder.aggregate({
      where: { projectId, tenantId, deletedAt: null, status: "approved" },
      _sum: { approvedCost: true },
    }),
  ]);

  const totalWeatherDelayHours = Number(weatherDelays._sum.hoursLost || 0);
  const totalExpenses = Number(expenses._sum.amount || 0);
  const totalCOs = Number(changeOrders._sum.approvedCost || 0);

  const inputs = {
    project: {
      startDate: project.startDate,
      estimatedEnd: project.estimatedEnd,
      budget: Number(project.budget || 0),
    },
    now,
    tasks: {
      total: tasks._count._all,
      completed: completedTasks._count._all,
    },
    openRfis,
    totalWeatherDelayHours,
    financials: {
      totalExpenses,
      totalCOs,
    },
  };

  const result = calculateProjectForecast(inputs);

  // Save to Database
  const forecast = await prisma.projectForecast.create({
    data: {
      tenantId,
      projectId,
      ...result,
    },
  });

  await cacheService.set(
    `analytics:${tenantId}:${projectId}:forecast`,
    forecast,
    300,
  );

  return forecast;
};

export const getLatestProjectForecast = async (
  projectId: string,
  tenantId: string,
) => {
  const cacheKey = `analytics:${tenantId}:${projectId}:forecast`;
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return cached;
  }

  const forecast = await prisma.projectForecast.findFirst({
    where: { projectId, tenantId },
    orderBy: { snapshotDate: "desc" },
  });

  if (forecast) {
    await cacheService.set(cacheKey, forecast, 300);
  }

  return forecast;
};
