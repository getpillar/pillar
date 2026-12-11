import { cacheService } from "@/plugins/cache.plugin.js";
import { NotFoundError } from "@/common/errors.js";
import { runWithDbTimeout } from "@/common/utils/db-timeout.util.js";
import type {
  ProjectEVMResponse,
  PortfolioEVMResponse,
  ProjectEVMMetrics,
  PortfolioEVMSummary,
  EVMHealthStatus,
} from "@pillar/shared";

export const calculateProjectEVMMetrics = (
  projectId: string,
  projectName: string,
  budgetItems: Array<{ estimatedCost: unknown; actualCost: unknown }>,
  tasks: Array<{ progressPercent: number | null }>,
  startDate?: Date | null,
  endDate?: Date | null,
  fallbackBudget?: number | null,
): ProjectEVMMetrics => {
  const now = new Date();

  // Calculate BAC & AC from budget items
  let totalEstimated = 0;
  let totalActual = 0;

  for (const item of budgetItems) {
    totalEstimated += Number(item.estimatedCost) || 0;
    totalActual += Number(item.actualCost) || 0;
  }

  const budgetAtCompletion =
    totalEstimated > 0
      ? totalEstimated
      : fallbackBudget && fallbackBudget > 0
        ? fallbackBudget
        : 0;
  const actualCost = Math.round(totalActual * 100) / 100;

  // Calculate actual progress percentage from tasks
  let actualProgressPercentage = 0;
  if (tasks.length > 0) {
    const totalTaskProgress = tasks.reduce(
      (sum, t) => sum + (t.progressPercent || 0),
      0,
    );
    actualProgressPercentage = Math.round(totalTaskProgress / tasks.length);
  }

  // Calculate planned progress percentage from dates
  let plannedProgressPercentage = actualProgressPercentage;
  if (startDate && endDate) {
    const startMs = startDate.getTime();
    const endMs = endDate.getTime();
    const nowMs = now.getTime();

    if (endMs > startMs) {
      if (nowMs >= endMs) {
        plannedProgressPercentage = 100;
      } else if (nowMs <= startMs) {
        plannedProgressPercentage = 0;
      } else {
        plannedProgressPercentage = Math.round(
          ((nowMs - startMs) / (endMs - startMs)) * 100,
        );
      }
    }
  }

  const plannedValue =
    Math.round(budgetAtCompletion * (plannedProgressPercentage / 100) * 100) /
    100;
  const earnedValue =
    Math.round(budgetAtCompletion * (actualProgressPercentage / 100) * 100) /
    100;

  const costVariance = Math.round((earnedValue - actualCost) * 100) / 100;
  const scheduleVariance = Math.round((earnedValue - plannedValue) * 100) / 100;

  const costPerformanceIndex =
    actualCost > 0
      ? Math.round((earnedValue / actualCost) * 100) / 100
      : earnedValue > 0
        ? 1.0
        : 1.0;

  const schedulePerformanceIndex =
    plannedValue > 0
      ? Math.round((earnedValue / plannedValue) * 100) / 100
      : earnedValue > 0
        ? 1.0
        : 1.0;

  const estimateAtCompletion =
    costPerformanceIndex > 0
      ? Math.round((budgetAtCompletion / costPerformanceIndex) * 100) / 100
      : budgetAtCompletion;

  const varianceAtCompletion =
    Math.round((budgetAtCompletion - estimateAtCompletion) * 100) / 100;

  const remainingBudget = budgetAtCompletion - actualCost;
  const remainingWork = budgetAtCompletion - earnedValue;
  const toCompletePerformanceIndex =
    remainingBudget > 0
      ? Math.round((remainingWork / remainingBudget) * 100) / 100
      : 1.0;

  let healthStatus: EVMHealthStatus = "HEALTHY";
  if (costPerformanceIndex < 0.95 && schedulePerformanceIndex < 0.95) {
    healthStatus = "CRITICAL";
  } else if (costPerformanceIndex < 0.95) {
    healthStatus = "COST_OVERRUN";
  } else if (schedulePerformanceIndex < 0.95) {
    healthStatus = "SCHEDULE_DELAY";
  }

  return {
    projectId,
    projectName,
    plannedProgressPercentage,
    actualProgressPercentage,
    budgetAtCompletion,
    plannedValue,
    earnedValue,
    actualCost,
    costVariance,
    scheduleVariance,
    costPerformanceIndex,
    schedulePerformanceIndex,
    estimateAtCompletion,
    varianceAtCompletion,
    toCompletePerformanceIndex,
    healthStatus,
  };
};

export const getProjectEVMMetrics = async (
  tenantId: string,
  projectId: string,
): Promise<{ data: ProjectEVMResponse }> => {
  const cacheKey = `analytics:${tenantId}:${projectId}:evm`;
  const cached = await cacheService.get<ProjectEVMResponse>(cacheKey);
  if (cached) {
    return { data: cached };
  }

  const { project, budgetItems, tasks } = await runWithDbTimeout(
    10000,
    async (db) => {
      const foundProject = await db.project.findFirst({
        where: { id: projectId, tenantId, deletedAt: null },
        select: {
          id: true,
          name: true,
          startDate: true,
          estimatedEnd: true,
          actualEnd: true,
          budget: true,
        },
      });

      if (!foundProject) {
        return {
          project: null,
          budgetItems: [],
          tasks: [],
        };
      }

      const [foundBudgetItems, foundTasks] = await Promise.all([
        db.budgetItem.findMany({
          where: { projectId, tenantId, deletedAt: null },
          select: { estimatedCost: true, actualCost: true },
        }),
        db.task.findMany({
          where: { projectId, tenantId, deletedAt: null },
          select: { progressPercent: true },
        }),
      ]);

      return {
        project: foundProject,
        budgetItems: foundBudgetItems,
        tasks: foundTasks,
      };
    },
  );

  if (!project) {
    throw new NotFoundError("Project");
  }

  const metrics = calculateProjectEVMMetrics(
    project.id,
    project.name,
    budgetItems,
    tasks,
    project.startDate,
    project.estimatedEnd || project.actualEnd,
    project.budget ? Number(project.budget) : null,
  );

  const resultData: ProjectEVMResponse = { metrics };
  await cacheService.set(cacheKey, resultData, 300);

  return { data: resultData };
};

import {
  getScopeCacheSuffix,
  resolveRestrictedProjectIds,
  type ProjectAccessScope,
} from "@/plugins/rbac.plugin.js";

export const getPortfolioEVMMetrics = async (
  tenantId: string,
  accessScope?: ProjectAccessScope,
): Promise<{ data: PortfolioEVMResponse }> => {
  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );
  const cacheKey =
    allowedProjectIds === undefined
      ? `analytics:${tenantId}:evm:portfolio`
      : `analytics:${tenantId}:evm:portfolio:${getScopeCacheSuffix(accessScope)}`;
  const cached = await cacheService.get<PortfolioEVMResponse>(cacheKey);
  if (cached) {
    return { data: cached };
  }

  const { projects, allBudgetItems, allTasks } = await runWithDbTimeout(
    10000,
    async (db) => {
      const foundProjects = await db.project.findMany({
        where: {
          tenantId,
          deletedAt: null,
          ...(allowedProjectIds !== undefined && {
            id: { in: allowedProjectIds },
          }),
        },
        select: {
          id: true,
          name: true,
          startDate: true,
          estimatedEnd: true,
          actualEnd: true,
          budget: true,
        },
        orderBy: { name: "asc" },
      });

      if (foundProjects.length === 0) {
        return {
          projects: foundProjects,
          allBudgetItems: [],
          allTasks: [],
        };
      }

      const projectIds = foundProjects.map((p) => p.id);

      const [foundBudgetItems, foundTasks] = await Promise.all([
        db.budgetItem.findMany({
          where: {
            projectId: { in: projectIds },
            tenantId,
            deletedAt: null,
          },
          select: {
            projectId: true,
            estimatedCost: true,
            actualCost: true,
          },
        }),
        db.task.findMany({
          where: {
            projectId: { in: projectIds },
            tenantId,
            deletedAt: null,
          },
          select: {
            projectId: true,
            progressPercent: true,
          },
        }),
      ]);

      return {
        projects: foundProjects,
        allBudgetItems: foundBudgetItems,
        allTasks: foundTasks,
      };
    },
  );

  const projectMetricsList: ProjectEVMMetrics[] = [];
  const healthCounts = {
    healthy: 0,
    costOverrun: 0,
    scheduleDelay: 0,
    critical: 0,
  };

  let totalBAC = 0;
  let totalPV = 0;
  let totalEV = 0;
  let totalAC = 0;

  if (projects.length === 0) {
    const emptySummary: PortfolioEVMSummary = {
      totalProjectsCount: 0,
      totalBudgetAtCompletion: 0,
      totalPlannedValue: 0,
      totalEarnedValue: 0,
      totalActualCost: 0,
      overallCostVariance: 0,
      overallScheduleVariance: 0,
      overallCPI: 1.0,
      overallSPI: 1.0,
      healthCounts,
      projects: [],
    };
    const resultData: PortfolioEVMResponse = { summary: emptySummary };
    await cacheService.set(cacheKey, resultData, 300);
    return { data: resultData };
  }

  // Group by projectId in memory
  const budgetItemsByProject = new Map<
    string,
    Array<{ estimatedCost: unknown; actualCost: unknown }>
  >();
  for (const item of allBudgetItems) {
    const pId =
      item.projectId ||
      (projects.length === 1 && projects[0] ? projects[0].id : undefined);
    if (!pId) continue;
    let list = budgetItemsByProject.get(pId);
    if (!list) {
      list = [];
      budgetItemsByProject.set(pId, list);
    }
    list.push(item);
  }

  const tasksByProject = new Map<
    string,
    Array<{ progressPercent: number | null }>
  >();
  for (const task of allTasks) {
    const pId =
      task.projectId ||
      (projects.length === 1 && projects[0] ? projects[0].id : undefined);
    if (!pId) continue;
    let list = tasksByProject.get(pId);
    if (!list) {
      list = [];
      tasksByProject.set(pId, list);
    }
    list.push(task);
  }

  for (const project of projects) {
    const budgetItems = budgetItemsByProject.get(project.id) || [];
    const tasks = tasksByProject.get(project.id) || [];

    const metrics = calculateProjectEVMMetrics(
      project.id,
      project.name,
      budgetItems,
      tasks,
      project.startDate,
      project.estimatedEnd || project.actualEnd,
      project.budget ? Number(project.budget) : null,
    );

    projectMetricsList.push(metrics);

    totalBAC += metrics.budgetAtCompletion;
    totalPV += metrics.plannedValue;
    totalEV += metrics.earnedValue;
    totalAC += metrics.actualCost;

    if (metrics.healthStatus === "HEALTHY") healthCounts.healthy++;
    else if (metrics.healthStatus === "COST_OVERRUN")
      healthCounts.costOverrun++;
    else if (metrics.healthStatus === "SCHEDULE_DELAY")
      healthCounts.scheduleDelay++;
    else if (metrics.healthStatus === "CRITICAL") healthCounts.critical++;
  }

  const overallCostVariance = Math.round((totalEV - totalAC) * 100) / 100;
  const overallScheduleVariance = Math.round((totalEV - totalPV) * 100) / 100;
  const overallCPI =
    totalAC > 0
      ? Math.round((totalEV / totalAC) * 100) / 100
      : totalEV > 0
        ? 1.0
        : 1.0;
  const overallSPI =
    totalPV > 0
      ? Math.round((totalEV / totalPV) * 100) / 100
      : totalEV > 0
        ? 1.0
        : 1.0;

  const summary: PortfolioEVMSummary = {
    totalProjectsCount: projects.length,
    totalBudgetAtCompletion: Math.round(totalBAC * 100) / 100,
    totalPlannedValue: Math.round(totalPV * 100) / 100,
    totalEarnedValue: Math.round(totalEV * 100) / 100,
    totalActualCost: Math.round(totalAC * 100) / 100,
    overallCostVariance,
    overallScheduleVariance,
    overallCPI,
    overallSPI,
    healthCounts,
    projects: projectMetricsList,
  };

  const resultData: PortfolioEVMResponse = { summary };
  await cacheService.set(cacheKey, resultData, 300);

  return { data: resultData };
};
