import {
  calculateProjectHealth,
  ProjectHealthMetrics,
  AnalyticsProjectSummary,
  SubcontractorAnalyticsStats,
  formatMoneyFixed,
} from "@pillar/shared";
import { logger } from "@/common/logger.js";
import { stringify } from "csv-stringify/sync";
import { cacheService } from "@/plugins/cache.plugin.js";
import { sanitizeRecordForCsv } from "@/common/utils/csv.util.js";
import { runWithDbTimeout } from "@/common/utils/db-timeout.util.js";
import {
  getScopeCacheSuffix,
  resolveRestrictedProjectIds,
  type ProjectAccessScope,
} from "@/plugins/rbac.plugin.js";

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

export const getAnalyticsSummary = async (
  tenantId: string,
  accessScope?: ProjectAccessScope,
) => {
  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );
  const cacheKey =
    allowedProjectIds === undefined
      ? `analytics:${tenantId}:summary`
      : `analytics:${tenantId}:summary:${getScopeCacheSuffix(accessScope)}`;
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return { data: cached as Record<string, unknown> };
  }

  const projectFilter =
    allowedProjectIds !== undefined
      ? { projectId: { in: allowedProjectIds } }
      : {};
  const projectIdFilter =
    allowedProjectIds !== undefined ? { id: { in: allowedProjectIds } } : {};

  const now = new Date();

  // 1. Critical Queries (Fail request if DB statement_timeout or JS guard exceeds 10s)
  const criticalQueries = runWithDbTimeout(10000, (db) =>
    Promise.all([
      db.project.findMany({
        where: { tenantId, deletedAt: null, ...projectIdFilter },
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
      db.budgetItem.groupBy({
        by: ["projectId"],
        where: { tenantId, deletedAt: null, ...projectFilter },
        _sum: { estimatedCost: true, actualCost: true },
      }),
      db.budgetItem.groupBy({
        by: ["status"],
        where: { tenantId, deletedAt: null, ...projectFilter },
        _count: true,
      }),
      db.task.groupBy({
        by: ["projectId", "status"],
        where: { tenantId, deletedAt: null, ...projectFilter },
        _count: true,
      }),
      db.budgetItem.groupBy({
        by: ["category"],
        where: { tenantId, deletedAt: null, ...projectFilter },
        _sum: { estimatedCost: true, actualCost: true },
      }),
      db.expense.groupBy({
        by: ["category"],
        where: { tenantId, deletedAt: null, ...projectFilter },
        _sum: { amount: true },
        _count: true,
      }),
      db.expense.findMany({
        where: { tenantId, deletedAt: null, ...projectFilter },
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
    ]),
  );

  // 2. Non-critical Health Queries (Enforces 8s DB statement_timeout + fallback)
  const healthQueries = runWithDbTimeout(8000, (db) =>
    Promise.all([
      db.task.count({
        where: {
          tenantId,
          ...projectFilter,
          status: { not: "completed" },
          dueDate: { lt: now },
          deletedAt: null,
        },
      }),
      db.rFI.findMany({
        where: {
          tenantId,
          ...projectFilter,
          status: { notIn: ["closed", "void", "answered"] },
          deletedAt: null,
        },
        select: {
          dateRequired: true,
          priority: true,
        },
      }),
      db.safetyIncident.findMany({
        where: {
          tenantId,
          ...projectFilter,
          status: { notIn: ["resolved", "closed"] },
        },
        select: {
          severity: true,
          oshaRecordable: true,
        },
      }),
    ]),
  );

  // Execute critical queries first, then health queries sequentially so one request
  // shares connection pool capacity without opening competing RLS transactions.
  const [
    projects,
    projectBudgetStats,
    budgetStatusRaw,
    taskStatusRaw,
    budgetCategoryRaw,
    expenses,
    recentExpenses,
  ] = await withTimeout(criticalQueries, 10250);

  const [overdueTasksCount, openRfis, openIncidents] = await withTimeout(
    healthQueries,
    8250,
    [
      0,
      [] as Array<{ dateRequired: Date | null; priority: string }>,
      [] as Array<{ severity: string; oshaRecordable: boolean }>,
    ] as [
      number,
      Array<{ dateRequired: Date | null; priority: string }>,
      Array<{ severity: string; oshaRecordable: boolean }>,
    ],
  );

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
  if (typeof cacheService.invalidateByTenantAndPattern === "function") {
    await cacheService.invalidateByTenantAndPattern(
      tenantId,
      `analytics:${tenantId}:summary:*`,
    );
  }
};

export const getSubcontractorPerformance = async (tenantId: string) => {
  const cacheKey = `analytics:${tenantId}:subcontractor-performance`;
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return { data: cached as Record<string, unknown>[] };
  }

  const [subcontractors, taskStats] = await runWithDbTimeout(15000, (db) =>
    Promise.all([
      db.subcontractor.findMany({
        where: { tenantId, isActive: true },
        select: {
          id: true,
          companyName: true,
          trade: true,
          rating: true,
          completedJobs: true,
          onTimePercent: true,
        },
      }),
      db.task.groupBy({
        by: ["subcontractorId", "status"],
        where: { tenantId, subcontractorId: { not: null } },
        _count: true,
      }),
    ]),
  );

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

  const completedTasks = await runWithDbTimeout(15000, (db) =>
    db.task.findMany({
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
    }),
  );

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

const ANALYTICS_EXPORT_BATCH_SIZE = 500;
const ANALYTICS_EXPORT_MAX_ROWS = 10_000;

/**
 * Streams analytics CSV output in bounded cursor batches with PostgreSQL statement_timeout
 * protection so large exports do not materialize full tables in Node.js memory.
 */
export async function* streamAnalyticsExport(
  tenantId: string,
  type: "portfolio" | "expenses" | "subcontractors",
  accessScope?: ProjectAccessScope,
): AsyncGenerator<string> {
  if (type === "portfolio") {
    const summary = await getAnalyticsSummary(tenantId, accessScope);
    const records = (
      summary.data.projectBreakdown as AnalyticsProjectSummary[]
    ).map((p) =>
      sanitizeRecordForCsv({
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
    yield stringify(records, { header: true });
    return;
  }

  if (type === "subcontractors") {
    const subStats = await getSubcontractorPerformance(tenantId);
    const records = (subStats.data as SubcontractorAnalyticsStats[]).map((s) =>
      sanitizeRecordForCsv({
        ID: s.id,
        "Company Name": s.companyName,
        Trade: s.trade,
        "Rating (1-5)": s.rating,
        "Completed Jobs": s.completedJobs,
        "Total Tasks Assigned": s.totalTasksAssigned,
        "Task Completion (%)": s.taskCompletionPercent,
        "On-Time Delivery (%)": `${s.onTimePercent}%`,
      }),
    );
    yield stringify(records, { header: true });
    return;
  }

  if (type === "expenses") {
    const allowedProjectIds = await resolveRestrictedProjectIds(
      tenantId,
      accessScope,
    );
    let cursorId: string | undefined;
    let exportedRows = 0;
    let isFirstBatch = true;

    while (exportedRows < ANALYTICS_EXPORT_MAX_ROWS) {
      const takeCount = Math.min(
        ANALYTICS_EXPORT_BATCH_SIZE,
        ANALYTICS_EXPORT_MAX_ROWS - exportedRows,
      );

      const batch = await runWithDbTimeout(15000, (db) =>
        db.expense.findMany({
          where: {
            tenantId,
            deletedAt: null,
            ...(allowedProjectIds !== undefined && {
              projectId: { in: allowedProjectIds },
            }),
          },
          include: { project: { select: { name: true } } },
          orderBy: [{ expenseDate: "desc" }, { id: "desc" }],
          take: takeCount,
          ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
        }),
      );

      if (batch.length === 0) {
        if (isFirstBatch) {
          yield stringify([], {
            header: true,
            columns: [
              "ID",
              "Expense Date",
              "Project Name",
              "Category",
              "Vendor",
              "Description",
              "Amount ($)",
            ],
          });
        }
        break;
      }

      const sanitizedBatch = batch.map((e) =>
        sanitizeRecordForCsv({
          ID: e.id,
          "Expense Date": e.expenseDate.toISOString().split("T")[0] ?? "",
          "Project Name": e.project?.name || "N/A",
          Category: e.category,
          Vendor: e.vendor || "N/A",
          Description: e.description || "N/A",
          "Amount ($)": formatMoneyFixed(e.amount, 2),
        }),
      );

      yield stringify(sanitizedBatch, { header: isFirstBatch });
      isFirstBatch = false;
      exportedRows += batch.length;
      cursorId = batch[batch.length - 1]?.id;

      if (batch.length < takeCount) {
        break;
      }
    }
    return;
  }

  throw new Error(`Unsupported export type: ${String(type)}`);
}

export const exportAnalytics = async (
  tenantId: string,
  type: "portfolio" | "expenses" | "subcontractors",
  accessScope?: ProjectAccessScope,
): Promise<string> => {
  const chunks: string[] = [];
  for await (const chunk of streamAnalyticsExport(
    tenantId,
    type,
    accessScope,
  )) {
    chunks.push(chunk);
  }
  return chunks.join("");
};
