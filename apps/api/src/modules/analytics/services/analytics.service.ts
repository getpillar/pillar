import { prisma } from "@pillar/database";
import {
  calculateProjectHealth,
  ProjectHealthMetrics,
  AnalyticsProjectSummary,
  SubcontractorAnalyticsStats,
} from "@pillar/shared";
import { logger } from "@/common/logger.js";
import { stringify } from "csv-stringify/sync";
import { cacheService } from "@/plugins/cache.plugin.js";
import { sanitizeRecordForCsv } from "@/common/utils/csv.util.js";

const withTimeout = <T>(
  promise: Promise<T>,
  timeoutMs = 10000,
  fallback?: T,
): Promise<T> => {
  let timeoutHandle: NodeJS.Timeout;
  const timeoutPromise = new Promise<T>((resolve, reject) => {
    timeoutHandle = setTimeout(() => {
      if (fallback !== undefined) resolve(fallback);
      else reject(new Error(`Analytics query timeout after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  return Promise.race([
    promise
      .then((res) => {
        clearTimeout(timeoutHandle);
        return res;
      })
      .catch((err) => {
        clearTimeout(timeoutHandle);
        if (fallback !== undefined) {
          logger.warn(err, "Analytics query error or timeout, falling back");
          return fallback;
        }
        logger.error(err, "Analytics query failed");
        throw err;
      }),
    timeoutPromise,
  ]);
};

export const ANALYTICS_CACHE_TTL_SECONDS = 900; // 15 minutes for executive analytics dashboards

export const getAnalyticsSummary = async (tenantId: string) => {
  const cacheKey = `analytics:${tenantId}:summary`;
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return { data: cached as Record<string, unknown> };
  }

  const now = new Date();

  // 1. Critical Queries (Fail request if they timeout/error)
  const criticalQueries = Promise.all([
    prisma.project.findMany({
      where: { tenantId, deletedAt: null },
      select: {
        id: true,
        name: true,
        status: true,
        budget: true,
        _count: { select: { tasks: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.budgetItem.groupBy({
      by: ["projectId"],
      where: { tenantId, deletedAt: null },
      _sum: { estimatedCost: true, actualCost: true },
    }),
    prisma.budgetItem.groupBy({
      by: ["status"],
      where: { tenantId, deletedAt: null },
      _count: true,
    }),
    prisma.task.groupBy({
      by: ["projectId", "status"],
      where: { tenantId, deletedAt: null },
      _count: true,
    }),
    prisma.budgetItem.groupBy({
      by: ["category"],
      where: { tenantId, deletedAt: null },
      _sum: { estimatedCost: true, actualCost: true },
    }),
    prisma.expense.groupBy({
      by: ["category"],
      where: { tenantId, deletedAt: null },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.expense.findMany({
      where: { tenantId, deletedAt: null },
      select: {
        id: true,
        description: true,
        amount: true,
        category: true,
        expenseDate: true,
        vendor: true,
        project: { select: { name: true } },
      },
      orderBy: { expenseDate: "desc" },
      take: 10,
    }),
  ]);

  // 2. Non-critical Health Queries (Consolidated: 3 queries instead of 8, with fallback on timeout/error)
  const healthQueries = Promise.all([
    prisma.task.count({
      where: {
        tenantId,
        status: { not: "completed" },
        dueDate: { lt: now },
        deletedAt: null,
      },
    }),
    prisma.rFI.findMany({
      where: {
        tenantId,
        status: { notIn: ["closed", "void", "answered"] },
        deletedAt: null,
      },
      select: {
        dateRequired: true,
        priority: true,
      },
    }),
    prisma.safetyIncident.findMany({
      where: {
        tenantId,
        status: { notIn: ["resolved", "closed"] },
      },
      select: {
        severity: true,
        oshaRecordable: true,
      },
    }),
  ]);

  const [
    [
      projects,
      projectBudgetStats,
      budgetStatusRaw,
      taskStatusRaw,
      budgetCategoryRaw,
      expenses,
      recentExpenses,
    ],
    [overdueTasksCount, openRfis, openIncidents],
  ] = await Promise.all([
    withTimeout(criticalQueries, 10000), // Fails if > 10s
    withTimeout(healthQueries, 8000, [
      0,
      [] as Array<{ dateRequired: Date | null; priority: string }>,
      [] as Array<{ severity: string; oshaRecordable: boolean }>,
    ] as [
      number,
      Array<{ dateRequired: Date | null; priority: string }>,
      Array<{ severity: string; oshaRecordable: boolean }>,
    ]), // Fallback to safe defaults if > 8s
  ]);

  // Derive active tasks directly from taskStatusRaw (eliminates redundant task.count query)
  const activeTasksCount = taskStatusRaw
    .filter((t) => t.status !== "completed")
    .reduce((acc, t) => acc + t._count, 0);

  // Derive RFI counts from consolidated findMany query
  const openRfisCount = openRfis.length;
  const overdueRfisCount = openRfis.filter(
    (r) => r.dateRequired && new Date(r.dateRequired) < now,
  ).length;
  const criticalOverdueRfisCount = openRfis.filter(
    (r) =>
      r.dateRequired &&
      new Date(r.dateRequired) < now &&
      (r.priority === "high" || r.priority === "urgent"),
  ).length;

  // Derive Safety Incident counts from consolidated findMany query
  const openIncidentsCount = openIncidents.length;
  const highCriticalIncidentsCount = openIncidents.filter(
    (i) => i.severity === "high" || i.severity === "critical",
  ).length;
  const oshaRecordableCount = openIncidents.filter(
    (i) => i.oshaRecordable,
  ).length;

  const projectSummaries = projects.map((project) => {
    const stats = projectBudgetStats.find((s) => s.projectId === project.id);
    const estimated = Number(stats?._sum?.estimatedCost || 0);
    const actual = Number(stats?._sum?.actualCost || 0);
    const projectBudget = Number(project.budget) || estimated;

    const projectTasks = taskStatusRaw.filter(
      (t) => t.projectId === project.id,
    );
    const totalTasks = projectTasks.reduce((acc, t) => acc + t._count, 0);
    const completedTasks =
      projectTasks.find((t) => t.status === "completed")?._count || 0;

    const taskCompletionRatio =
      totalTasks > 0 ? completedTasks / totalTasks : 0;

    // Predictive EAC (Estimate at Completion)
    let eac = estimated;
    if (taskCompletionRatio > 0 && taskCompletionRatio < 1 && actual > 0) {
      // Extrapolate final cost based on current actual cost and task progress
      eac = actual / taskCompletionRatio;
    } else if (taskCompletionRatio === 1) {
      eac = actual;
    }

    const isAtRisk = eac > projectBudget && projectBudget > 0;

    return {
      id: project.id,
      name: project.name,
      status: project.status,
      budget: projectBudget,
      estimated,
      actual,
      variance: estimated - actual,
      eac: Math.round(eac),
      isAtRisk,
      utilization:
        projectBudget > 0 ? Math.round((actual / projectBudget) * 100) : 0,
      taskCount: project._count.tasks,
    };
  });

  const totalBudget = projectSummaries.reduce((s, p) => s + p.budget, 0);
  const totalEstimated = projectSummaries.reduce((s, p) => s + p.estimated, 0);
  const totalActual = projectSummaries.reduce((s, p) => s + p.actual, 0);

  const expenseByCategory = expenses.map((e) => ({
    category: e.category,
    total: Number(e._sum.amount) || 0,
    count: e._count,
  }));

  const budgetStatusCounts = {
    pending: budgetStatusRaw.find((s) => s.status === "pending")?._count || 0,
    approved: budgetStatusRaw.find((s) => s.status === "approved")?._count || 0,
    paid: budgetStatusRaw.find((s) => s.status === "paid")?._count || 0,
  };

  const budgetByCategory = budgetCategoryRaw.map((item) => ({
    category: item.category,
    estimated: Number(item._sum?.estimatedCost || 0),
    actual: Number(item._sum?.actualCost || 0),
    variance:
      Number(item._sum?.estimatedCost || 0) -
      Number(item._sum?.actualCost || 0),
  }));

  const overBudgetProjects = projectSummaries.filter(
    (p) => p.actual > p.budget && p.budget > 0,
  );

  const portfolioHealthMetrics: ProjectHealthMetrics = {
    tasks: {
      active: activeTasksCount,
      overdue: overdueTasksCount,
    },
    budget: {
      total: totalBudget,
      spent: totalActual,
    },
    rfis: {
      open: openRfisCount,
      overdue: overdueRfisCount,
      criticalOverdue: criticalOverdueRfisCount,
    },
    safety: {
      openIncidents: openIncidentsCount,
      highCriticalIncidents: highCriticalIncidentsCount,
      oshaRecordable: oshaRecordableCount,
    },
  };

  const portfolioHealth = calculateProjectHealth(portfolioHealthMetrics);

  const resultData = {
    overview: {
      totalProjects: projects.length,
      activeProjects: projects.filter((p) => p.status === "active").length,
      totalBudget,
      totalEstimated,
      totalActual,
      totalVariance: totalEstimated - totalActual,
      overallUtilization:
        totalBudget > 0 ? Math.round((totalActual / totalBudget) * 100) : 0,
      overBudgetCount: overBudgetProjects.length,
      atRiskCount: projectSummaries.filter((p) => p.isAtRisk).length,
      portfolioHealth: portfolioHealth.score,
      openRfis: openRfisCount,
      openIncidents: openIncidentsCount,
      overdueTasks: overdueTasksCount,
      activeTasks: activeTasksCount,
    },
    projectBreakdown: projectSummaries,
    expenseByCategory,
    budgetByCategory,
    budgetStatusCounts,
    recentExpenses: recentExpenses.map((e) => ({
      id: e.id,
      description: e.description,
      amount: Number(e.amount),
      category: e.category,
      date: e.expenseDate.toISOString().split("T")[0],
      vendor: e.vendor,
      projectName: e.project.name,
    })),
  };

  await cacheService.set(cacheKey, resultData, ANALYTICS_CACHE_TTL_SECONDS);

  return {
    data: resultData,
  };
};

export const invalidateAnalyticsSummary = async (
  tenantId: string,
): Promise<void> => {
  await cacheService.del(`analytics:${tenantId}:summary`);
};

export const getSubcontractorPerformance = async (tenantId: string) => {
  const cacheKey = `analytics:${tenantId}:subcontractor-performance`;
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return { data: cached as Record<string, unknown>[] };
  }

  const subcontractors = await prisma.subcontractor.findMany({
    where: { tenantId, isActive: true },
    select: {
      id: true,
      companyName: true,
      trade: true,
      rating: true,
      completedJobs: true,
      onTimePercent: true,
    },
  });

  const taskStats = await prisma.task.groupBy({
    by: ["subcontractorId", "status"],
    where: { tenantId, subcontractorId: { not: null } },
    _count: true,
  });

  const taskMap = taskStats.reduce(
    (acc, stat) => {
      if (stat.subcontractorId) {
        let subAcc = acc[stat.subcontractorId];
        if (!subAcc) {
          subAcc = { total: 0, completed: 0 };
          acc[stat.subcontractorId] = subAcc;
        }
        subAcc.total += stat._count;
        if (stat.status === "completed") {
          subAcc.completed += stat._count;
        }
      }
      return acc;
    },
    {} as Record<string, { total: number; completed: number }>,
  );

  const leaderboard = subcontractors.map((sub) => {
    const stats = taskMap[sub.id] || { total: 0, completed: 0 };
    const taskCompletionPercent =
      stats.total > 0 ? (stats.completed / stats.total) * 100 : 0;
    const computedOnTimePercent = sub.onTimePercent
      ? Number(sub.onTimePercent)
      : taskCompletionPercent;

    return {
      id: sub.id,
      companyName: sub.companyName,
      trade: sub.trade || "General",
      rating: sub.rating ? Number(sub.rating) : 0,
      completedJobs: sub.completedJobs || stats.completed,
      taskCompletionPercent,
      onTimePercent: computedOnTimePercent,
      defectRate: 0,
      safetyIncidents: 0,
      totalTasksAssigned: stats.total,
    };
  });

  leaderboard.sort((a, b) => {
    if (b.taskCompletionPercent !== a.taskCompletionPercent) {
      return b.taskCompletionPercent - a.taskCompletionPercent;
    }
    return b.rating - a.rating;
  });

  await cacheService.set(cacheKey, leaderboard, ANALYTICS_CACHE_TTL_SECONDS);

  return { data: leaderboard };
};

export const getTaskVelocity = async (projectId: string, tenantId: string) => {
  const cacheKey = `analytics:${tenantId}:${projectId}:task-velocity`;
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return { data: cached as Record<string, unknown>[] };
  }

  // Aggregate by week for the last 12 weeks
  const WEEKS = 12;
  const now = new Date();
  const startDate = new Date();
  startDate.setDate(now.getDate() - WEEKS * 7);
  startDate.setHours(0, 0, 0, 0);

  const completedTasks = await prisma.task.findMany({
    where: {
      projectId,
      tenantId,
      status: "completed",
      completedAt: {
        gte: startDate,
      },
    },
    select: {
      completedAt: true,
      estimatedHours: true,
      actualHours: true,
    },
  });

  // Group by week
  const velocityData: Record<
    string,
    {
      weekStartDate: Date;
      completedCount: number;
      estimatedHours: number;
      actualHours: number;
    }
  > = {};

  // Initialize last 12 weeks with 0
  for (let i = WEEKS - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i * 7);
    // get start of week (Sunday)
    const day = d.getDay();
    const diff = d.getDate() - day;
    const weekStart = new Date(d.setDate(diff));
    weekStart.setHours(0, 0, 0, 0);

    const weekKey = weekStart.toISOString().split("T")[0] ?? "";
    // eslint-disable-next-line security/detect-object-injection
    velocityData[weekKey] = {
      weekStartDate: weekStart,
      completedCount: 0,
      estimatedHours: 0,
      actualHours: 0,
    };
  }

  completedTasks.forEach((task) => {
    if (!task.completedAt) return;

    const d = new Date(task.completedAt);
    const day = d.getDay();
    const diff = d.getDate() - day;
    const weekStart = new Date(d.setDate(diff));
    weekStart.setHours(0, 0, 0, 0);

    const weekKey = weekStart.toISOString().split("T")[0] ?? "";
    // eslint-disable-next-line security/detect-object-injection
    const weekData = velocityData[weekKey];
    if (weekData) {
      weekData.completedCount += 1;
      weekData.estimatedHours += Number(task.estimatedHours) || 0;
      weekData.actualHours += Number(task.actualHours) || 0;
    }
  });

  const sortedVelocity = Object.values(velocityData).sort(
    (a, b) => a.weekStartDate.getTime() - b.weekStartDate.getTime(),
  );

  const formattedData = sortedVelocity.map((item) => {
    // Format "Week of Oct 12"
    const weekStr = item.weekStartDate.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    return {
      week: `Week of ${weekStr}`,
      completedTasks: item.completedCount,
      estimatedHours: item.estimatedHours,
      actualHours: item.actualHours,
    };
  });

  await cacheService.set(cacheKey, formattedData, ANALYTICS_CACHE_TTL_SECONDS);

  return {
    data: formattedData,
  };
};

export const exportAnalytics = async (
  tenantId: string,
  type: "portfolio" | "expenses" | "subcontractors",
): Promise<string> => {
  let records: Record<string, string | number | boolean>[] = [];

  if (type === "portfolio") {
    const summary = await getAnalyticsSummary(tenantId);

    records = (summary.data.projectBreakdown as AnalyticsProjectSummary[]).map(
      (p) => ({
        ID: p.id,
        "Project Name": p.name,
        Status: p.status,
        "Budget ($)": p.budget,
        "Estimated Cost ($)": p.estimated,
        "Actual Cost ($)": p.actual,
        "Variance ($)": p.variance,
        "Utilization (%)": p.utilization,
        "Total Tasks": p.taskCount,
      }),
    );
  } else if (type === "expenses") {
    // Get a reasonable number of expenses for export, e.g., the last 1000
    const expenses = await prisma.expense.findMany({
      where: { tenantId, deletedAt: null },
      include: { project: { select: { name: true } } },
      orderBy: { expenseDate: "desc" },
      take: 1000,
    });

    records = expenses.map((e) => ({
      ID: e.id,
      "Expense Date": e.expenseDate.toISOString().split("T")[0] ?? "",
      "Project Name": e.project?.name || "N/A",
      Category: e.category,
      Vendor: e.vendor || "N/A",
      Description: e.description || "N/A",
      "Amount ($)": Number(e.amount),
    }));
  } else if (type === "subcontractors") {
    const subStats = await getSubcontractorPerformance(tenantId);

    records = (subStats.data as SubcontractorAnalyticsStats[]).map((s) => ({
      ID: s.id,
      "Company Name": s.companyName,
      Trade: s.trade,
      "Rating (1-5)": s.rating,
      "Completed Jobs": s.completedJobs,
      "Total Tasks Assigned": s.totalTasksAssigned,
      "Task Completion (%)": s.taskCompletionPercent,
      "On-Time Delivery (%)": `${s.onTimePercent}%`,
    }));
  } else {
    throw new Error(`Unsupported export type: ${String(type)}`);
  }

  // Sanitize all cells against CSV formula injection (CWE-1236)
  const sanitizedRecords = records.map((r) => sanitizeRecordForCsv(r));
  return stringify(sanitizedRecords, { header: true });
};
