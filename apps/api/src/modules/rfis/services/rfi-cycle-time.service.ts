import { prisma } from "@pillar/database";
import { notifyUsers } from "@/common/integrations/notifications.js";
import {
  resolveRestrictedProjectIds,
  resolveScopedProjectFilter,
  type ProjectAccessScope,
} from "@/plugins/rbac.plugin.js";
import type {
  CycleTimeIntelligenceResponse,
  CycleTimeMetrics,
  AgingDistribution,
  BallInCourtSummary,
  BallInCourt,
} from "@pillar/shared";

const DEFAULT_TARGET_DAYS = 7;

function calculateDaysDifference(start: Date, end: Date): number {
  return Math.max(
    0,
    Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)),
  );
}

const ALL_BALL_IN_COURT_PARTIES: BallInCourt[] = [
  "architect",
  "engineer",
  "contractor",
  "owner",
  "consultant",
];

export const getCycleTimeIntelligence = async (
  tenantId: string,
  projectId?: string,
  accessScope?: ProjectAccessScope,
): Promise<{ data: CycleTimeIntelligenceResponse }> => {
  const now = new Date();

  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );
  const projectFilter = resolveScopedProjectFilter(
    projectId,
    allowedProjectIds,
  );

  const rfiWhere: Record<string, unknown> = { tenantId, deletedAt: null };
  const submittalWhere: Record<string, unknown> = { tenantId, deletedAt: null };
  if (projectFilter !== undefined) {
    rfiWhere.projectId = projectFilter;
    submittalWhere.projectId = projectFilter;
  }

  const [rfis, submittals] = await Promise.all([
    prisma.rFI.findMany({
      where: rfiWhere,
      select: {
        id: true,
        status: true,
        ballInCourt: true,
        dateSubmitted: true,
        dateRequired: true,
        dateAnswered: true,
        createdAt: true,
      },
    }),
    prisma.submittal.findMany({
      where: submittalWhere,
      select: {
        id: true,
        status: true,
        ballInCourt: true,
        dateSubmitted: true,
        dueDate: true,
        dateReviewed: true,
        createdAt: true,
      },
    }),
  ]);

  // Process RFI Metrics
  const openRfis = rfis.filter((r) =>
    ["open", "under_review", "draft"].includes(r.status),
  );
  const closedRfis = rfis.filter((r) =>
    ["answered", "closed"].includes(r.status),
  );

  let totalRfiResponseDays = 0;
  let resolvedRfiCount = 0;
  for (const rfi of closedRfis) {
    if (rfi.dateAnswered) {
      const submitDate = rfi.dateSubmitted || rfi.createdAt;
      totalRfiResponseDays += calculateDaysDifference(
        submitDate,
        rfi.dateAnswered,
      );
      resolvedRfiCount++;
    }
  }
  const avgRfiResponseDays =
    resolvedRfiCount > 0
      ? Math.round((totalRfiResponseDays / resolvedRfiCount) * 10) / 10
      : 0;

  const rfiAging: AgingDistribution = {
    bucket0To7: 0,
    bucket8To14: 0,
    bucket15To30: 0,
    bucket30Plus: 0,
  };
  let rfiOverdueCount = 0;

  const rfiBicMap = new Map<
    string,
    { total: number; overdue: number; totalDays: number }
  >();
  for (const party of ALL_BALL_IN_COURT_PARTIES) {
    rfiBicMap.set(party, { total: 0, overdue: 0, totalDays: 0 });
  }

  for (const rfi of openRfis) {
    const startDate = rfi.dateSubmitted || rfi.createdAt;
    const daysOpen = calculateDaysDifference(startDate, now);
    const isOverdue = rfi.dateRequired && rfi.dateRequired < now;

    if (isOverdue) rfiOverdueCount++;

    if (daysOpen <= 7) rfiAging.bucket0To7++;
    else if (daysOpen <= 14) rfiAging.bucket8To14++;
    else if (daysOpen <= 30) rfiAging.bucket15To30++;
    else rfiAging.bucket30Plus++;

    const bic = (rfi.ballInCourt || "contractor").toLowerCase();
    const entry = rfiBicMap.get(bic) || { total: 0, overdue: 0, totalDays: 0 };
    entry.total++;
    if (isOverdue) entry.overdue++;
    entry.totalDays += daysOpen;
    rfiBicMap.set(bic, entry);
  }

  const rfiBicBreakdown: BallInCourtSummary[] = Array.from(
    rfiBicMap.entries(),
  ).map(([party, data]) => ({
    party: party as BallInCourt,
    totalCount: data.total,
    overdueCount: data.overdue,
    avgDaysOpen:
      data.total > 0 ? Math.round((data.totalDays / data.total) * 10) / 10 : 0,
  }));

  const rfiMetrics: CycleTimeMetrics = {
    avgResponseDays: avgRfiResponseDays,
    targetResponseDays: DEFAULT_TARGET_DAYS,
    totalOpenCount: openRfis.length,
    totalOverdueCount: rfiOverdueCount,
    agingDistribution: rfiAging,
    ballInCourtBreakdown: rfiBicBreakdown,
  };

  // Process Submittal Metrics
  const openSubmittals = submittals.filter((s) =>
    ["open", "under_review", "draft"].includes(s.status),
  );
  const closedSubmittals = submittals.filter((s) =>
    ["approved", "approved_as_noted", "closed"].includes(s.status),
  );

  let totalSubmittalResponseDays = 0;
  let resolvedSubmittalCount = 0;
  for (const sub of closedSubmittals) {
    if (sub.dateReviewed) {
      const submitDate = sub.dateSubmitted || sub.createdAt;
      totalSubmittalResponseDays += calculateDaysDifference(
        submitDate,
        sub.dateReviewed,
      );
      resolvedSubmittalCount++;
    }
  }
  const avgSubmittalResponseDays =
    resolvedSubmittalCount > 0
      ? Math.round((totalSubmittalResponseDays / resolvedSubmittalCount) * 10) /
        10
      : 0;

  const submittalAging: AgingDistribution = {
    bucket0To7: 0,
    bucket8To14: 0,
    bucket15To30: 0,
    bucket30Plus: 0,
  };
  let submittalOverdueCount = 0;

  const submittalBicMap = new Map<
    string,
    { total: number; overdue: number; totalDays: number }
  >();
  for (const party of ALL_BALL_IN_COURT_PARTIES) {
    submittalBicMap.set(party, { total: 0, overdue: 0, totalDays: 0 });
  }

  for (const sub of openSubmittals) {
    const startDate = sub.dateSubmitted || sub.createdAt;
    const daysOpen = calculateDaysDifference(startDate, now);
    const isOverdue = sub.dueDate && sub.dueDate < now;

    if (isOverdue) submittalOverdueCount++;

    if (daysOpen <= 7) submittalAging.bucket0To7++;
    else if (daysOpen <= 14) submittalAging.bucket8To14++;
    else if (daysOpen <= 30) submittalAging.bucket15To30++;
    else submittalAging.bucket30Plus++;

    const bic = (sub.ballInCourt || "contractor").toLowerCase();
    const entry = submittalBicMap.get(bic) || {
      total: 0,
      overdue: 0,
      totalDays: 0,
    };
    entry.total++;
    if (isOverdue) entry.overdue++;
    entry.totalDays += daysOpen;
    submittalBicMap.set(bic, entry);
  }

  const submittalBicBreakdown: BallInCourtSummary[] = Array.from(
    submittalBicMap.entries(),
  ).map(([party, data]) => ({
    party: party as BallInCourt,
    totalCount: data.total,
    overdueCount: data.overdue,
    avgDaysOpen:
      data.total > 0 ? Math.round((data.totalDays / data.total) * 10) / 10 : 0,
  }));

  const submittalMetrics: CycleTimeMetrics = {
    avgResponseDays: avgSubmittalResponseDays,
    targetResponseDays: DEFAULT_TARGET_DAYS,
    totalOpenCount: openSubmittals.length,
    totalOverdueCount: submittalOverdueCount,
    agingDistribution: submittalAging,
    ballInCourtBreakdown: submittalBicBreakdown,
  };

  // Compute Overall Health Score (0-100)
  const totalOpen = openRfis.length + openSubmittals.length;
  const totalOverdue = rfiOverdueCount + submittalOverdueCount;
  const onTimePercentage =
    totalOpen > 0 ? ((totalOpen - totalOverdue) / totalOpen) * 100 : 100;

  const avgResponse = Math.max(avgRfiResponseDays, avgSubmittalResponseDays);
  const cycleTimePerformance =
    avgResponse === 0
      ? 100
      : Math.max(0, 100 - (avgResponse - DEFAULT_TARGET_DAYS) * 5);

  const overallHealthScore = Math.min(
    100,
    Math.max(
      0,
      Math.round(onTimePercentage * 0.6 + cycleTimePerformance * 0.4),
    ),
  );

  return {
    data: {
      rfis: rfiMetrics,
      submittals: submittalMetrics,
      overallHealthScore,
    },
  };
};

export const checkOverdueAndEscalate = async (tenantId: string) => {
  const now = new Date();

  const [overdueRfis, overdueSubmittals] = await Promise.all([
    prisma.rFI.findMany({
      where: {
        tenantId,
        deletedAt: null,
        status: { in: ["open", "under_review"] },
        dateRequired: { lt: now },
      },
      select: {
        id: true,
        rfiNumber: true,
        subject: true,
        projectId: true,
        ballInCourt: true,
        assignedToId: true,
        dateRequired: true,
      },
    }),
    prisma.submittal.findMany({
      where: {
        tenantId,
        deletedAt: null,
        status: { in: ["open", "under_review"] },
        dueDate: { lt: now },
      },
      select: {
        id: true,
        submittalNumber: true,
        title: true,
        projectId: true,
        ballInCourt: true,
        assignedToId: true,
        dueDate: true,
      },
    }),
  ]);

  const admins = await prisma.tenantMembership.findMany({
    where: { tenantId, role: { in: ["owner", "admin", "manager"] } },
    select: { userId: true },
  });

  const baseUserIds = admins
    .map((a: { userId: string }) => a.userId)
    .filter((id): id is string => Boolean(id));

  let escalatedRfisCount = 0;
  for (const rfi of overdueRfis) {
    const userIds = Array.from(
      new Set([...baseUserIds, rfi.assignedToId]),
    ).filter((id): id is string => Boolean(id));

    if (userIds.length > 0) {
      await notifyUsers(prisma, {
        tenantId,
        userIds,
        type: "rfi_overdue_escalation",
        title: `Overdue RFI Escalation: ${rfi.rfiNumber}`,
        message: `RFI "${rfi.subject}" assigned to ${rfi.ballInCourt.toUpperCase()} is past due!`,
        link: `/projects/${rfi.projectId}/rfis/${rfi.id}`,
        priority: "urgent",
      });
      escalatedRfisCount++;
    }
  }

  let escalatedSubmittalsCount = 0;
  for (const sub of overdueSubmittals) {
    const userIds = Array.from(
      new Set([...baseUserIds, sub.assignedToId]),
    ).filter((id): id is string => Boolean(id));

    if (userIds.length > 0) {
      await notifyUsers(prisma, {
        tenantId,
        userIds,
        type: "submittal_overdue_escalation",
        title: `Overdue Submittal Escalation: ${sub.submittalNumber}`,
        message: `Submittal "${sub.title}" assigned to ${sub.ballInCourt.toUpperCase()} is past due!`,
        link: `/projects/${sub.projectId}/submittals/${sub.id}`,
        priority: "urgent",
      });
      escalatedSubmittalsCount++;
    }
  }

  return { data: { escalatedRfisCount, escalatedSubmittalsCount } };
};
