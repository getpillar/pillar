import { prisma } from "@pillar/database";
import type { ScopeCreepData } from "@pillar/shared";

export const getScopeCreepData = async (
  projectId: string,
  tenantId: string,
): Promise<ScopeCreepData> => {
  const project = await prisma.project.findUnique({
    where: { id: projectId, tenantId },
  });

  if (!project) {
    throw new Error("Project not found");
  }

  const baselineBudget = project.budget ? project.budget.toNumber() : null;
  let baselineScheduleDays: number | null = null;
  if (project.startDate && project.estimatedEnd) {
    const diffTime = Math.abs(
      project.estimatedEnd.getTime() - project.startDate.getTime(),
    );
    baselineScheduleDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  }

  // Fetch approved Change Orders
  const changeOrders = await prisma.changeOrder.findMany({
    where: {
      projectId,
      tenantId,
      status: "approved",
    },
  });

  // Fetch RFIs that are Open/Under Review and have cost/schedule impacts
  const activeRfis = await prisma.rFI.findMany({
    where: {
      projectId,
      tenantId,
      status: { in: ["open", "under_review"] },
      OR: [{ costImpact: true }, { scheduleImpact: true }],
    },
  });

  let budgetImpactAmount = 0;
  let scheduleImpactDays = 0;

  // Add CO impacts
  for (const co of changeOrders) {
    if (co.approvedCost) budgetImpactAmount += co.approvedCost.toNumber();
    if (co.scheduleDays) scheduleImpactDays += co.scheduleDays;
  }

  // Add RFI impacts
  for (const rfi of activeRfis) {
    if (rfi.costImpact && rfi.costAmount) {
      budgetImpactAmount += rfi.costAmount.toNumber();
    }
    if (rfi.scheduleImpact && rfi.scheduleDays) {
      scheduleImpactDays += rfi.scheduleDays;
    }
  }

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
    hasBaseline,
    baselineBudget,
    baselineScheduleDays,
    budgetImpactAmount,
    budgetCreepPercentage,
    budgetAlertLevel,
    scheduleImpactDays,
    scheduleCreepPercentage,
    scheduleAlertLevel,
  };
};
