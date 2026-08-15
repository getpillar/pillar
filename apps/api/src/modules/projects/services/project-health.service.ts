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
    where: { id, tenantId },
    select: { id: true },
  });

  if (!project) {
    return null;
  }

  const now = new Date();

  // 1. Task Metrics
  const activeTasksCount = await prisma.task.count({
    where: {
      projectId: id,
      tenantId,
      status: { not: "completed" },
    },
  });

  const overdueTasksCount = await prisma.task.count({
    where: {
      projectId: id,
      tenantId,
      status: { not: "completed" },
      dueDate: { lt: now },
    },
  });

  // 2. Budget Metrics
  const budgetAgg = await prisma.budgetItem.aggregate({
    where: { projectId: id, tenantId },
    _sum: { estimatedCost: true, actualCost: true },
  });

  const budgetTotal = Number(budgetAgg._sum.estimatedCost || 0);
  const budgetSpent = Number(budgetAgg._sum.actualCost || 0);

  // 3. RFI Metrics
  const openRfisCount = await prisma.rFI.count({
    where: {
      projectId: id,
      tenantId,
      status: { notIn: ["closed", "void", "answered"] },
    },
  });

  const overdueRfisCount = await prisma.rFI.count({
    where: {
      projectId: id,
      tenantId,
      status: { notIn: ["closed", "void", "answered"] },
      dateRequired: { lt: now },
    },
  });

  const criticalOverdueRfisCount = await prisma.rFI.count({
    where: {
      projectId: id,
      tenantId,
      status: { notIn: ["closed", "void", "answered"] },
      dateRequired: { lt: now },
      priority: { in: ["high", "urgent"] },
    },
  });

  // 4. Safety Metrics
  const openIncidentsCount = await prisma.safetyIncident.count({
    where: {
      projectId: id,
      tenantId,
      status: { notIn: ["resolved", "closed"] },
    },
  });

  const highCriticalIncidentsCount = await prisma.safetyIncident.count({
    where: {
      projectId: id,
      tenantId,
      status: { notIn: ["resolved", "closed"] },
      severity: { in: ["high", "critical"] },
    },
  });

  const oshaRecordableCount = await prisma.safetyIncident.count({
    where: {
      projectId: id,
      tenantId,
      status: { notIn: ["resolved", "closed"] },
      oshaRecordable: true,
    },
  });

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
