export interface ProjectForecastInputs {
  project: {
    startDate: Date;
    estimatedEnd: Date;
    budget: number;
  };
  now: Date;
  tasks: {
    total: number;
    completed: number;
  };
  openRfis: number;
  totalWeatherDelayHours: number;
  financials: {
    totalExpenses: number;
    totalCOs: number;
  };
}

export interface ProjectForecastResult {
  predictedEndDate: Date;
  p50Date: Date;
  p80Date: Date;
  p95Date: Date;
  predictedCostAtCompletion: number;
  scheduleRiskScore: number;
  trendDirection: string;
  topFactors: Array<{
    factor: string;
    impact: string;
    description?: string;
  }>;
}

export const calculateProjectForecast = (
  inputs: ProjectForecastInputs,
): ProjectForecastResult => {
  const { project, now, tasks, openRfis, totalWeatherDelayHours, financials } =
    inputs;

  const topFactors: Array<{
    factor: string;
    impact: string;
    description?: string;
  }> = [];

  const taskCompletionRate =
    tasks.total > 0 ? tasks.completed / tasks.total : 1;

  // Heuristic Model
  let scheduleRiskScore = 10; // Base risk
  let addedDays = 0;

  if (
    taskCompletionRate < 0.5 &&
    now >
      new Date(
        project.startDate.getTime() +
          (project.estimatedEnd.getTime() - project.startDate.getTime()) / 2,
      )
  ) {
    scheduleRiskScore += 30;
    addedDays += 14;
    topFactors.push({
      factor: "Low Task Velocity",
      impact: "high",
      description: "Less than 50% tasks completed past midpoint.",
    });
  }

  if (openRfis > 5) {
    scheduleRiskScore += 15;
    addedDays += 5;
    topFactors.push({
      factor: "High Open RFIs",
      impact: "medium",
      description: `${openRfis} open RFIs delaying progress.`,
    });
  }

  if (totalWeatherDelayHours > 24) {
    scheduleRiskScore += 10;
    addedDays += Math.floor(totalWeatherDelayHours / 8);
    topFactors.push({
      factor: "Weather Delays",
      impact: "medium",
      description: `${totalWeatherDelayHours} hours lost to weather.`,
    });
  }

  scheduleRiskScore = Math.min(100, Math.max(0, scheduleRiskScore));

  const predictedEndDate = new Date(project.estimatedEnd);
  predictedEndDate.setDate(predictedEndDate.getDate() + addedDays);

  const p50Date = new Date(predictedEndDate);
  const p80Date = new Date(predictedEndDate);
  p80Date.setDate(p80Date.getDate() + Math.floor(addedDays * 1.5) + 5);
  const p95Date = new Date(predictedEndDate);
  p95Date.setDate(p95Date.getDate() + Math.floor(addedDays * 2.0) + 14);

  const predictedCostAtCompletion =
    project.budget + financials.totalCOs + financials.totalExpenses * 0.1; // Naive heuristic

  let trendDirection = "stable";
  if (scheduleRiskScore > 50) trendDirection = "deteriorating";
  else if (scheduleRiskScore < 20) trendDirection = "improving";

  return {
    predictedEndDate,
    p50Date,
    p80Date,
    p95Date,
    predictedCostAtCompletion,
    scheduleRiskScore,
    trendDirection,
    topFactors,
  };
};
