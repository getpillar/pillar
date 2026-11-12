import { prisma } from "@pillar/database";
import { calculateProjectHealth, ProjectHealthMetrics } from "@pillar/shared";
import { cacheService } from "@/plugins/cache.plugin.js";

export const getProjectHealth = async (id: string, tenantId: string) => {
  const cacheKey = `tenant:${tenantId}:project:${id}:health`;
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return cached as ReturnType<typeof calculateProjectHealth> & {
      metrics: ProjectHealthMetrics;
    };
  }

  const project = await prisma.project.findFirst({
    where: { id, tenantId, deletedAt: null },
    select: { id: true },
  });

  if (!project) {
    return null;
  }

  const now = new Date();

  const [
    activeTasksCount,
    overdueTasksCount,
    budgetAgg,
    openRfisCount,
    overdueRfisCount,
    criticalOverdueRfisCount,
    openIncidentsCount,
    highCriticalIncidentsCount,
    oshaRecordableCount,
  ] = await Promise.all([
    // 1. Task Metrics
    prisma.task.count({
      where: {
        projectId: id,
        tenantId,
        deletedAt: null,
        status: { not: "completed" },
      },
    }),
    prisma.task.count({
      where: {
        projectId: id,
        tenantId,
        deletedAt: null,
        status: { not: "completed" },
        dueDate: { lt: now },
      },
    }),
    // 2. Budget Metrics
    prisma.budgetItem.aggregate({
      where: { projectId: id, tenantId, deletedAt: null },
      _sum: { estimatedCost: true, actualCost: true },
    }),
    // 3. RFI Metrics
    prisma.rFI.count({
      where: {
        projectId: id,
        tenantId,
        deletedAt: null,
        status: { notIn: ["closed", "void", "answered"] },
      },
    }),
    prisma.rFI.count({
      where: {
        projectId: id,
        tenantId,
        deletedAt: null,
        status: { notIn: ["closed", "void", "answered"] },
        dateRequired: { lt: now },
      },
    }),
    prisma.rFI.count({
      where: {
        projectId: id,
        tenantId,
        deletedAt: null,
        status: { notIn: ["closed", "void", "answered"] },
        dateRequired: { lt: now },
        priority: { in: ["high", "urgent"] },
      },
    }),
    // 4. Safety Metrics
    prisma.safetyIncident.count({
      where: {
        projectId: id,
        tenantId,
        deletedAt: null,
        status: { notIn: ["resolved", "closed"] },
      },
    }),
    prisma.safetyIncident.count({
      where: {
        projectId: id,
        tenantId,
        deletedAt: null,
        status: { notIn: ["resolved", "closed"] },
        severity: { in: ["high", "critical"] },
      },
    }),
    prisma.safetyIncident.count({
      where: {
        projectId: id,
        tenantId,
        deletedAt: null,
        status: { notIn: ["resolved", "closed"] },
        oshaRecordable: true,
      },
    }),
  ]);

  const budgetTotal = Number(budgetAgg._sum.estimatedCost || 0);
  const budgetSpent = Number(budgetAgg._sum.actualCost || 0);

  const metrics: ProjectHealthMetrics = {
    tasks: {
      active: activeTasksCount,
      overdue: overdueTasksCount,
    },
    budget: {
      total: budgetTotal,
      spent: budgetSpent,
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

  const healthResult = calculateProjectHealth(metrics);

  const result = {
    ...healthResult,
    metrics,
  };

  await cacheService.set(cacheKey, result, 60);

  return result;
};
