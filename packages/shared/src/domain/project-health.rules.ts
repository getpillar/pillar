export interface ProjectHealthMetrics {
  tasks: {
    active: number;
    overdue: number;
  };
  budget: {
    total: number;
    spent: number;
  };
  rfis: {
    open: number;
    /** Total overdue RFIs (including critical overdue RFIs). */
    overdue: number;
    /** Subset of overdue RFIs with high or urgent priority. */
    criticalOverdue: number;
  };
  safety: {
    openIncidents: number;
    highCriticalIncidents: number;
    oshaRecordable: number;
  };
}

export interface ProjectHealthResult {
  score: number; // 0-100
  status: "on_track" | "at_risk" | "off_track";
  factors: {
    schedule: number; // 0-100
    budget: number; // 0-100
    rfi: number; // 0-100
    safety: number; // 0-100
  };
}

/**
 * Calculates a composite health score (0-100) for a project.
 * Uses a weighted sum: Schedule 30%, Budget 30%, RFIs 20%, Safety 20%.
 */
export function calculateProjectHealth(
  metrics: ProjectHealthMetrics,
): ProjectHealthResult {
  // 1. Schedule Health (30% weight)
  // Deduct points based on the percentage of active tasks that are overdue
  let scheduleScore = 100;
  if (metrics.tasks.active > 0) {
    const overdueRatio = metrics.tasks.overdue / metrics.tasks.active;
    scheduleScore = Math.max(0, 100 - Math.round(overdueRatio * 100));
  } else if (metrics.tasks.overdue > 0) {
    scheduleScore = 0; // Weird edge case, but handle it gracefully
  }

  // 2. Budget Health (30% weight)
  // Deduct heavily if over budget. At 50% over budget, score is 0.
  let budgetScore = 100;
  if (metrics.budget.total > 0 && metrics.budget.spent > metrics.budget.total) {
    const overageRatio =
      (metrics.budget.spent - metrics.budget.total) / metrics.budget.total;
    budgetScore = Math.max(0, 100 - Math.round(overageRatio * 200));
  }

  // 3. RFI Health (20% weight)
  // Deduct 10 points per standard overdue RFI and 20 points per critical overdue RFI.
  // Callers pass `criticalOverdue` as a subset of `overdue`, so subtract critical
  // from total overdue (clamped at 0) to prevent double-counting or under-counting
  // if non-overlapping/out-of-range counts are supplied.
  const totalOverdueRfis = Math.max(0, metrics.rfis.overdue);
  const criticalOverdueRfis = Math.max(0, metrics.rfis.criticalOverdue);
  const nonCriticalOverdueRfis = Math.max(
    0,
    totalOverdueRfis - criticalOverdueRfis,
  );
  const rfiDeductions = nonCriticalOverdueRfis * 10 + criticalOverdueRfis * 20;
  const rfiScore = Math.max(0, 100 - rfiDeductions);

  // 4. Safety Health (20% weight)
  // Deduct 25 points per high/critical open incident, 50 points per OSHA recordable.
  let safetyScore = 100;
  const safetyDeductions =
    metrics.safety.highCriticalIncidents * 25 +
    metrics.safety.oshaRecordable * 50;
  safetyScore = Math.max(0, 100 - safetyDeductions);

  // Calculate composite score
  const compositeScore = Math.round(
    scheduleScore * 0.3 +
      budgetScore * 0.3 +
      rfiScore * 0.2 +
      safetyScore * 0.2,
  );

  // Determine status
  let status: "on_track" | "at_risk" | "off_track" = "on_track";
  if (compositeScore < 60) {
    status = "off_track";
  } else if (compositeScore < 80) {
    status = "at_risk";
  }

  // Override logic: A project cannot be 'on_track' if it has open OSHA recordable incidents
  if (metrics.safety.oshaRecordable > 0 && status === "on_track") {
    status = "at_risk";
  }

  return {
    score: compositeScore,
    status,
    factors: {
      schedule: scheduleScore,
      budget: budgetScore,
      rfi: rfiScore,
      safety: safetyScore,
    },
  };
}
