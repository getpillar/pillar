import { prisma } from "@pillar/database";

export async function generateReport(
  projectId: string,
  tenantId: string,
  start: Date,
  end: Date,
  period: string,
) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: {
      id: true,
      name: true,
      status: true,
      budget: true,
      startDate: true,
      estimatedEnd: true,
    },
  });

  if (!project) {
    return { error: "NOT_FOUND" };
  }

  const dailyReports = await prisma.dailyReport.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      reportDate: { gte: start, lte: end },
    },
    orderBy: { reportDate: "asc" },
    include: {
      author: { select: { id: true, name: true } },
    },
    take: 500,
  });

  const expenses = await prisma.expense.findMany({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      expenseDate: { gte: start, lte: end },
    },
    take: 500,
  });

  const expenseByCategory: Record<string, number> = {};
  let totalExpenses = 0;
  for (const exp of expenses) {
    const amount = Number(exp.amount) || 0;
    totalExpenses += amount;
    expenseByCategory[exp.category] =
      (expenseByCategory[exp.category] || 0) + amount;
  }

  const tasks = await prisma.task.findMany({
    where: { projectId, tenantId, deletedAt: null },
    select: { status: true, progressPercent: true },
    take: 500,
  });

  const taskStats = {
    total: tasks.length,
    completed: tasks.filter((t: { status: string }) => t.status === "completed")
      .length,
    inProgress: tasks.filter(
      (t: { status: string }) => t.status === "in_progress",
    ).length,
    pending: tasks.filter((t: { status: string }) => t.status === "pending")
      .length,
    blocked: tasks.filter((t: { status: string }) => t.status === "blocked")
      .length,
    avgProgress:
      tasks.length > 0
        ? Math.round(
            tasks.reduce(
              (sum: number, t: { progressPercent: number | null }) =>
                sum + (t.progressPercent || 0),
              0,
            ) / tasks.length,
          )
        : 0,
  };

  const budgetItems = await prisma.budgetItem.findMany({
    where: { projectId, tenantId, deletedAt: null },
    select: { estimatedCost: true, actualCost: true, category: true },
    take: 500,
  });

  const budgetHealth = {
    totalBudget: Number(project.budget) || 0,
    totalEstimated: budgetItems.reduce(
      (sum: number, b: { estimatedCost: unknown }) =>
        sum + (Number(b.estimatedCost) || 0),
      0,
    ),
    totalActual: budgetItems.reduce(
      (sum: number, b: { actualCost: unknown }) =>
        sum + (Number(b.actualCost) || 0),
      0,
    ),
    percentSpent: 0 as number,
    overBudgetItems: budgetItems.filter(
      (b: { actualCost: unknown; estimatedCost: unknown }) =>
        Number(b.actualCost) > Number(b.estimatedCost),
    ).length,
  };
  budgetHealth.percentSpent =
    budgetHealth.totalBudget > 0
      ? Math.round((budgetHealth.totalActual / budgetHealth.totalBudget) * 100)
      : 0;

  const photoCount = await prisma.photo.count({
    where: {
      projectId,
      tenantId,
      createdAt: { gte: start, lte: end },
    },
  });

  const openRfiCount = await prisma.rFI.count({
    where: {
      projectId,
      tenantId,
      status: { in: ["open", "draft", "under_review"] },
    },
  });

  const safetyIncidents = await prisma.safetyIncident.count({
    where: {
      projectId,
      tenantId,
      deletedAt: null,
      incidentDate: { gte: start, lte: end },
    },
  });

  const changeOrders = await prisma.changeOrder.findMany({
    where: { projectId, tenantId, deletedAt: null },
    select: { status: true, estimatedCost: true, approvedCost: true },
    take: 500,
  });

  const changeOrderSummary = {
    total: changeOrders.length,
    pending: changeOrders.filter((co: { status: string }) =>
      ["draft", "submitted", "under_review"].includes(co.status),
    ).length,
    approved: changeOrders.filter(
      (co: { status: string }) => co.status === "approved",
    ).length,
    totalValue: changeOrders.reduce(
      (sum: number, co: { approvedCost: unknown; estimatedCost: unknown }) =>
        sum + (Number(co.approvedCost) || Number(co.estimatedCost) || 0),
      0,
    ),
  };

  const workerCounts = dailyReports
    .map((r: { workersCount: number | null }) => r.workersCount || 0)
    .filter((c: number) => c > 0);
  const workerStats = {
    avgWorkers:
      workerCounts.length > 0
        ? Math.round(
            workerCounts.reduce((a: number, b: number) => a + b, 0) /
              workerCounts.length,
          )
        : 0,
    maxWorkers: workerCounts.length > 0 ? Math.max(...workerCounts) : 0,
    reportsCount: dailyReports.length,
  };

  return {
    data: {
      period,
      dateRange: {
        start: start.toISOString(),
        end: end.toISOString(),
      },
      project,
      dailyReports: dailyReports.map(
        (r: {
          id: string;
          reportDate: Date;
          weather: string | null;
          workSummary: string | null;
          issues: string | null;
          workersCount: number | null;
          author: { name: string } | null;
        }) => ({
          id: r.id,
          reportDate: r.reportDate,
          weather: r.weather,
          workSummary: r.workSummary,
          issues: r.issues,
          workersCount: r.workersCount,
          author: r.author?.name,
        }),
      ),
      expenses: {
        total: totalExpenses,
        byCategory: expenseByCategory,
        count: expenses.length,
      },
      tasks: taskStats,
      budgetHealth,
      photos: { count: photoCount },
      rfis: { openCount: openRfiCount },
      safety: { incidentCount: safetyIncidents },
      changeOrders: changeOrderSummary,
      workers: workerStats,
      generatedAt: new Date().toISOString(),
    },
  };
}
