import { prisma } from "@pillar/database";
import type { ScopeCreepData } from "@pillar/shared";

export type ScopeCreepResult =
  | { error: "NOT_FOUND" }
  | { data: ScopeCreepData };

export const getScopeCreepData = async (
  projectId: string,
  tenantId: string,
): Promise<ScopeCreepResult> => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, tenantId, deletedAt: null },
    select: { id: true, budget: true, startDate: true, estimatedEnd: true },
  });

  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const baselineBudget = project.budget ? Number(project.budget) : null;
  let baselineScheduleDays: number | null = null;
  if (project.startDate && project.estimatedEnd) {
    const diffTime = Math.abs(
      project.estimatedEnd.getTime() - project.startDate.getTime(),
    );
    baselineScheduleDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  }

  // Aggregate approved Change Orders and open impacted RFIs without unbounded row loads
  const [changeOrderAgg, rfiCostAgg, rfiScheduleAgg] = await Promise.all([
    prisma.changeOrder.aggregate({
      where: {
        projectId,
        tenantId,
        deletedAt: null,
        status: "approved",
      },
      _sum: { approvedCost: true, scheduleDays: true },
    }),
    prisma.rFI.aggregate({
      where: {
        projectId,
        tenantId,
        deletedAt: null,
        status: { in: ["open", "under_review"] },
        costImpact: true,
      },
      _sum: { costAmount: true },
    }),
    prisma.rFI.aggregate({
      where: {
        projectId,
        tenantId,
        deletedAt: null,
        status: { in: ["open", "under_review"] },
        scheduleImpact: true,
      },
      _sum: { scheduleDays: true },
    }),
  ]);

  const budgetImpactAmount =
    Number(changeOrderAgg._sum.approvedCost ?? 0) +
    Number(rfiCostAgg._sum.costAmount ?? 0);
  const scheduleImpactDays =
    Number(changeOrderAgg._sum.scheduleDays ?? 0) +
    Number(rfiScheduleAgg._sum.scheduleDays ?? 0);

  const hasBaseline =
    baselineBudget !== null &&
    baselineScheduleDays !== null &&
    baselineScheduleDays > 0;

  let budgetCreepPercentage = 0;
  if (baselineBudget && baselineBudget > 0) {
    budgetCreepPercentage = (budgetImpactAmount / baselineBudget) * 100;
  }

  let scheduleCreepPercentage = 0;
  if (baselineScheduleDays && baselineScheduleDays > 0) {
    scheduleCreepPercentage = (scheduleImpactDays / baselineScheduleDays) * 100;
  }

  let budgetAlertLevel: "ok" | "warning" | "critical" = "ok";
  if (budgetCreepPercentage >= 10) budgetAlertLevel = "critical";
  else if (budgetCreepPercentage >= 5) budgetAlertLevel = "warning";

  let scheduleAlertLevel: "ok" | "warning" | "critical" = "ok";
  if (scheduleCreepPercentage >= 10) scheduleAlertLevel = "critical";
  else if (scheduleCreepPercentage >= 5) scheduleAlertLevel = "warning";

  return {
    data: {
      hasBaseline,
      baselineBudget,
      baselineScheduleDays,
      budgetImpactAmount,
      budgetCreepPercentage,
      budgetAlertLevel,
      scheduleImpactDays,
      scheduleCreepPercentage,
      scheduleAlertLevel,
    },
  };
};
