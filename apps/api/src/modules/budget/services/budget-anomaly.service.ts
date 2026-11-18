import { prisma } from "@pillar/database";
import { notifyUsers } from "@/common/integrations/notifications.js";
import type {
  BudgetAnomalyResponse,
  BudgetItemAnomaly,
  BudgetBurnRateSummary,
  BudgetCategory,
  AnomalyType,
  AnomalySeverity,
} from "@pillar/shared";

export const analyzeBudgetAnomalies = async (
  tenantId: string,
  projectId: string,
): Promise<{ data: BudgetAnomalyResponse }> => {
  const [budgetItems, tasks] = await Promise.all([
    prisma.budgetItem.findMany({
      where: { tenantId, projectId, deletedAt: null },
      orderBy: { category: "asc" },
    }),
    prisma.task.findMany({
      where: { tenantId, projectId, deletedAt: null },
      select: { progressPercent: true, status: true },
    }),
  ]);

  // Compute average project progress percentage from tasks
  let projectProgressPercentage = 0;
  if (tasks.length > 0) {
    const totalProgress = tasks.reduce(
      (sum, t) => sum + (t.progressPercent || 0),
      0,
    );
    projectProgressPercentage = Math.round(totalProgress / tasks.length);
  }

  let totalEstimatedCost = 0;
  let totalActualCost = 0;
  let criticalOverrunCount = 0;
  let highBurnPaceCount = 0;

  const anomalies: BudgetItemAnomaly[] = [];

  for (const item of budgetItems) {
    const estimatedCost = Number(item.estimatedCost) || 0;
    const effectiveBudget =
      item.revisedCost !== undefined && item.revisedCost !== null
        ? Number(item.revisedCost)
        : estimatedCost;
    const actualCost = Number(item.actualCost) || 0;
    totalEstimatedCost += effectiveBudget;
    totalActualCost += actualCost;

    const burnRatePercentage =
      effectiveBudget > 0
        ? Math.round((actualCost / effectiveBudget) * 100)
        : actualCost > 0
          ? 100
          : 0;

    const variancePercentage = Math.round(
      burnRatePercentage - projectProgressPercentage,
    );
    const projectedOverrun = Math.max(0, actualCost - effectiveBudget);

    let anomalyType: AnomalyType = "ON_TRACK";
    let severity: AnomalySeverity = "normal";
    let recommendation = "Spending pace is on track relative to progress.";

    const alertThresholdNum = item.alertThreshold
      ? Number(item.alertThreshold)
      : 80;

    if (actualCost > effectiveBudget && effectiveBudget > 0) {
      anomalyType = "CRITICAL_OVERRUN";
      severity = "critical";
      recommendation = `Actual cost exceeds budget limit by $${projectedOverrun.toLocaleString()}. Immediate budget adjustment or scope change required.`;
      criticalOverrunCount++;
    } else if (
      variancePercentage >= 20 &&
      burnRatePercentage >= 30 &&
      effectiveBudget > 0
    ) {
      anomalyType = "HIGH_BURN_PACE";
      severity = "warning";
      recommendation = `Burn rate (${burnRatePercentage}%) is ${variancePercentage}% ahead of project progress (${projectProgressPercentage}%). Review upcoming expenditure velocity.`;
      highBurnPaceCount++;
    } else if (burnRatePercentage >= alertThresholdNum && effectiveBudget > 0) {
      anomalyType = "THRESHOLD_BREACH";
      severity = "warning";
      recommendation = `Cost has reached ${burnRatePercentage}%, breaching configured alert threshold of ${alertThresholdNum}%.`;
    }

    if (severity !== "normal" || anomalyType !== "ON_TRACK") {
      anomalies.push({
        budgetItemId: item.id,
        category: item.category as BudgetCategory,
        description: item.description,
        estimatedCost: effectiveBudget,
        actualCost,
        burnRatePercentage,
        projectProgressPercentage,
        variancePercentage,
        projectedOverrun,
        anomalyType,
        severity,
        recommendation,
      });
    }
  }

  const overallBurnRatePercentage =
    totalEstimatedCost > 0
      ? Math.round((totalActualCost / totalEstimatedCost) * 100)
      : 0;

  const overallVariancePercentage = Math.round(
    overallBurnRatePercentage - projectProgressPercentage,
  );
  const projectedProjectOverrun = Math.max(
    0,
    totalActualCost - totalEstimatedCost,
  );

  // Compute composite budget health score (0-100)
  let healthDeduction = 0;
  if (totalEstimatedCost > 0 && totalActualCost > totalEstimatedCost) {
    healthDeduction += 30;
  }
  healthDeduction += criticalOverrunCount * 20;
  healthDeduction += highBurnPaceCount * 10;
  if (overallVariancePercentage > 15) {
    healthDeduction += 15;
  }

  const budgetHealthScore = Math.max(0, Math.min(100, 100 - healthDeduction));

  const summary: BudgetBurnRateSummary = {
    totalEstimatedCost,
    totalActualCost,
    overallBurnRatePercentage,
    projectProgressPercentage,
    variancePercentage: overallVariancePercentage,
    projectedProjectOverrun,
    totalAnomaliesCount: anomalies.length,
    criticalOverrunCount,
    highBurnPaceCount,
    budgetHealthScore,
  };

  return { data: { summary, anomalies } };
};

export const detectAndAlertBudgetAnomalies = async (
  tenantId: string,
  projectId: string,
) => {
  const analysis = await analyzeBudgetAnomalies(tenantId, projectId);
  const { summary, anomalies } = analysis.data;

  const criticalAnomalies = anomalies.filter(
    (a) => a.severity === "critical" || a.anomalyType === "HIGH_BURN_PACE",
  );

  if (criticalAnomalies.length === 0) {
    return { data: { alertedCount: 0, anomaliesFound: anomalies.length } };
  }

  const admins = await prisma.tenantMembership.findMany({
    where: { tenantId, role: { in: ["owner", "admin", "manager"] } },
    select: { userId: true },
  });

  const userIds = Array.from(
    new Set(admins.map((a: { userId: string }) => a.userId)),
  ).filter((id): id is string => Boolean(id));

  let alertedCount = 0;
  const topAnomaly = criticalAnomalies[0];

  if (userIds.length > 0 && topAnomaly) {
    await notifyUsers(prisma, {
      tenantId,
      userIds,
      type: "budget_anomaly_alert",
      title: `Budget Variance Anomaly: ${criticalAnomalies.length} Item(s) Flagged`,
      message: `Project budget anomaly detected! "${topAnomaly.category}" (${topAnomaly.description}) is burning at ${topAnomaly.burnRatePercentage}% vs ${topAnomaly.projectProgressPercentage}% project progress.`,
      link: `/projects/${projectId}/budget`,
      priority: summary.criticalOverrunCount > 0 ? "urgent" : "high",
    });
    alertedCount = userIds.length;
  }

  // Update alertSent on flagged budget items
  const flaggedIds = criticalAnomalies.map((a) => a.budgetItemId);
  if (flaggedIds.length > 0) {
    await prisma.budgetItem.updateMany({
      where: { id: { in: flaggedIds }, tenantId },
      data: { alertSent: true },
    });
  }

  return { data: { alertedCount, anomaliesFound: anomalies.length } };
};
