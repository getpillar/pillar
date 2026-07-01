import { prisma } from "@pillar/database";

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
  const topFactors: Array<{
    factor: string;
    impact: string;
    description?: string;
  }> = [];

  // Fetch Signals
  // Task Velocity
  const tasks = await prisma.task.aggregate({
    where: { projectId, tenantId },
    _count: { _all: true },
  });
  const completedTasks = await prisma.task.aggregate({
    where: { projectId, tenantId, status: "completed" },
    _count: { _all: true },
  });
  const taskCompletionRate =
    tasks._count._all > 0 ? completedTasks._count._all / tasks._count._all : 1;

  // Open RFIs
  const openRfis = await prisma.rFI.count({
    where: {
      projectId,
      tenantId,
      status: { notIn: ["closed", "void", "answered"] },
    },
  });

  // Weather Delays
  const weatherDelays = await prisma.weatherDelay.aggregate({
    where: { projectId, tenantId },
    _sum: { hoursLost: true },
  });
  const totalWeatherDelayHours = Number(weatherDelays._sum.hoursLost || 0);

  // Financials
  const budget = Number(project.budget || 0);
  const expenses = await prisma.expense.aggregate({
    where: { projectId, tenantId, status: { not: "rejected" } },
    _sum: { amount: true },
  });
  const totalExpenses = Number(expenses._sum.amount || 0);

  const changeOrders = await prisma.changeOrder.aggregate({
    where: { projectId, tenantId, status: "approved" },
    _sum: { approvedCost: true },
  });
  const totalCOs = Number(changeOrders._sum.approvedCost || 0);

  // Heuristic Model
  let scheduleRiskScore = 10; // Base risk
  let addedDays = 0;

  if (
    taskCompletionRate < 0.5 &&
    now >
      new Date(
        project.startDate.getTime() +
          (project.estimatedEnd.getTime() - project.startDate.getTime()) / 2,
      )
  ) {
    scheduleRiskScore += 30;
    addedDays += 14;
    topFactors.push({
      factor: "Low Task Velocity",
      impact: "high",
      description: "Less than 50% tasks completed past midpoint.",
    });
  }

  if (openRfis > 5) {
    scheduleRiskScore += 15;
    addedDays += 5;
    topFactors.push({
      factor: "High Open RFIs",
      impact: "medium",
      description: `${openRfis} open RFIs delaying progress.`,
    });
  }

  if (totalWeatherDelayHours > 24) {
    scheduleRiskScore += 10;
    addedDays += Math.floor(totalWeatherDelayHours / 8);
    topFactors.push({
      factor: "Weather Delays",
      impact: "medium",
      description: `${totalWeatherDelayHours} hours lost to weather.`,
    });
  }

  scheduleRiskScore = Math.min(100, Math.max(0, scheduleRiskScore));

  const predictedEndDate = new Date(project.estimatedEnd);
  predictedEndDate.setDate(predictedEndDate.getDate() + addedDays);

  const p50Date = new Date(predictedEndDate);
  const p80Date = new Date(predictedEndDate);
  p80Date.setDate(p80Date.getDate() + Math.floor(addedDays * 1.5) + 5);
  const p95Date = new Date(predictedEndDate);
  p95Date.setDate(p95Date.getDate() + Math.floor(addedDays * 2.0) + 14);

  const predictedCostAtCompletion = budget + totalCOs + totalExpenses * 0.1; // Naive heuristic

  let trendDirection = "stable";
  if (scheduleRiskScore > 50) trendDirection = "deteriorating";
  else if (scheduleRiskScore < 20) trendDirection = "improving";

  // Save to Database
  const forecast = await prisma.projectForecast.create({
    data: {
      tenantId,
      projectId,
      predictedEndDate,
      p50Date,
      p80Date,
      p95Date,
      predictedCostAtCompletion,
      scheduleRiskScore,
      topFactors,
      trendDirection,
    },
  });

  return forecast;
};

export const getLatestProjectForecast = async (
  projectId: string,
  tenantId: string,
) => {
  return prisma.projectForecast.findFirst({
    where: { projectId, tenantId },
    orderBy: { snapshotDate: "desc" },
  });
};
