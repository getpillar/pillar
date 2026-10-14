import { PrismaClient } from "@pillar/database";

export async function generateSafetyRiskSnapshot(
  prisma: PrismaClient,
  tenantId: string,
  projectId: string,
  periodDays: number = 30,
) {
  const now = new Date();
  const periodEnd = new Date(now);
  const periodStart = new Date(
    now.getTime() - periodDays * 24 * 60 * 60 * 1000,
  );

  // 1. Fetch safety incidents in period
  const incidents = await prisma.safetyIncident.findMany({
    where: {
      projectId,
      tenantId,
      incidentDate: { gte: periodStart, lte: periodEnd },
      deletedAt: null,
    },
  });

  let nearMissCount = 0;
  let firstAidCount = 0;
  let recordableCount = 0;
  let lostTimeCount = 0;
  let totalDaysLost = 0;
  let totalRestrictedDays = 0;

  let baseRiskScore = 0;

  const weatherCount: Record<string, number> = {};

  for (const incident of incidents) {
    if (incident.incidentType === "near_miss") {
      nearMissCount++;
      baseRiskScore += 1;
    } else if (incident.incidentType === "first_aid") {
      firstAidCount++;
      baseRiskScore += 3;
    } else if (incident.incidentType === "recordable") {
      recordableCount++;
      baseRiskScore += 10;
    } else if (incident.incidentType === "lost_time") {
      lostTimeCount++;
      baseRiskScore += 20;
    } else {
      baseRiskScore += 2;
    }

    totalDaysLost += incident.daysLost || 0;
    totalRestrictedDays += incident.restrictedDays || 0;

    if (incident.weather) {
      weatherCount[incident.weather] =
        (weatherCount[incident.weather] || 0) + 1;
    }
  }

  // Cap score at 100
  const overallRiskScore = Math.min(
    100,
    Math.max(0, baseRiskScore * (30 / periodDays)),
  );

  // Calculate TRIR (assume 160 hours per worker per month for simplicity if timecards aren't fully populated)
  // Let's check timecards for real hours if possible.
  const timecards = await prisma.timecard.findMany({
    where: {
      projectId,
      tenantId,
      cardDate: { gte: periodStart, lte: periodEnd },
    },
  });

  let totalHours = 0;
  for (const tc of timecards) {
    totalHours += Number(tc.totalHours || 0);
  }

  if (totalHours === 0 && incidents.length > 0) {
    totalHours = 2000; // Fallback to avoid div by zero if no timecards but incidents exist
  }

  let totalRecordableRate = 0;
  if (totalHours > 0) {
    totalRecordableRate = (recordableCount * 200000) / totalHours;
  }

  let dartRate = 0;
  if (totalHours > 0) {
    dartRate = ((lostTimeCount + recordableCount) * 200000) / totalHours; // Simplified DART
  }

  // Risk Factors
  const riskFactors = [];
  if (lostTimeCount > 0) {
    riskFactors.push({
      factor: "Lost Time Incidents",
      score: 90,
      description: `${lostTimeCount} incidents resulting in lost time`,
    });
  }
  if (recordableCount > 0) {
    riskFactors.push({
      factor: "OSHA Recordables",
      score: 75,
      description: `${recordableCount} recordable incidents`,
    });
  }
  if (nearMissCount >= 3) {
    riskFactors.push({
      factor: "High Near Miss Volume",
      score: 60,
      description: `${nearMissCount} near misses reported`,
    });
  }

  // Recommendations
  const recommendations = [];
  if (overallRiskScore >= 50 || lostTimeCount > 0) {
    recommendations.push({
      priority: "critical",
      action: "Conduct Safety Stand-Down",
      reason:
        "High risk score or lost time incident detected in recent period.",
    });
  }
  if (nearMissCount > 0) {
    recommendations.push({
      priority: "medium",
      action: "Review Near Miss Logs",
      reason:
        "Identify root causes of near misses before they become recordables.",
    });
  }

  // Trend detection
  // Compare to previous period
  const prevPeriodStart = new Date(
    periodStart.getTime() - periodDays * 24 * 60 * 60 * 1000,
  );
  const prevIncidents = await prisma.safetyIncident.count({
    where: {
      projectId,
      tenantId,
      incidentDate: { gte: prevPeriodStart, lt: periodStart },
      deletedAt: null,
    },
  });

  let trendDirection = "stable";
  if (incidents.length > prevIncidents + 1) {
    trendDirection = "deteriorating";
  } else if (incidents.length < prevIncidents - 1) {
    trendDirection = "improving";
  }

  const weatherCorrelation = {
    highRiskWeather: Object.keys(weatherCount).filter(
      // eslint-disable-next-line security/detect-object-injection
      (w) => (weatherCount[w] ?? 0) >= 2,
    ),
    incidentsByWeather: weatherCount,
  };

  const snapshot = await prisma.safetyRiskSnapshot.upsert({
    where: {
      projectId_snapshotDate: {
        projectId,
        snapshotDate: now,
      },
    },
    update: {
      periodStart,
      periodEnd,
      totalIncidents: incidents.length,
      nearMissCount,
      firstAidCount,
      recordableCount,
      lostTimeCount,
      totalDaysLost,
      totalRestrictedDays,
      totalRecordableRate,
      dartRate,
      overallRiskScore,
      trendDirection,
      riskFactors,
      recommendations,
      subcontractorRisks: [],
      weatherCorrelation,
    },
    create: {
      tenantId,
      projectId,
      snapshotDate: now,
      periodStart,
      periodEnd,
      totalIncidents: incidents.length,
      nearMissCount,
      firstAidCount,
      recordableCount,
      lostTimeCount,
      totalDaysLost,
      totalRestrictedDays,
      totalRecordableRate,
      dartRate,
      overallRiskScore,
      trendDirection,
      riskFactors,
      recommendations,
      subcontractorRisks: [],
      weatherCorrelation,
    },
  });

  return snapshot;
}
