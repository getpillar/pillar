import { prisma } from "@pillar/database";
import { notifyUsers } from "@/common/integrations/notifications.js";
import {
  resolveRestrictedProjectIds,
  resolveScopedProjectFilter,
  type ProjectAccessScope,
} from "@/plugins/rbac.plugin.js";
import type {
  DocumentApprovalBottleneckResponse,
  DocumentApprovalBottleneckSummary,
  DocumentApprovalAgingDistribution,
  ReviewerBottleneckItem,
} from "@pillar/shared";

const DEFAULT_TARGET_REVIEW_DAYS = 5;

function calculateDaysDifference(start: Date, end: Date): number {
  return Math.max(
    0,
    Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)),
  );
}

export const getDocumentApprovalBottleneckSummary = async (
  tenantId: string,
  projectId?: string,
  accessScope?: ProjectAccessScope,
): Promise<{ data: DocumentApprovalBottleneckResponse }> => {
  const now = new Date();

  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );
  const projectFilter = resolveScopedProjectFilter(
    projectId,
    allowedProjectIds,
  );

  const where: Record<string, unknown> = {
    tenantId,
    deletedAt: null,
  };

  if (projectFilter !== undefined) {
    where.document = { projectId: projectFilter, deletedAt: null };
  }

  const approvals = await prisma.documentApproval.findMany({
    where,
    include: {
      document: { select: { id: true, name: true, projectId: true } },
      reviewer: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  const pendingApprovals = approvals.filter((a) => a.status === "pending");
  const resolvedApprovals = approvals.filter((a) =>
    ["approved", "rejected", "revise"].includes(a.status),
  );

  let totalTurnaroundDays = 0;
  let resolvedWithDateCount = 0;
  for (const app of resolvedApprovals) {
    if (app.reviewedAt) {
      totalTurnaroundDays += calculateDaysDifference(
        app.createdAt,
        app.reviewedAt,
      );
      resolvedWithDateCount++;
    }
  }

  const avgTurnaroundDays =
    resolvedWithDateCount > 0
      ? Math.round((totalTurnaroundDays / resolvedWithDateCount) * 10) / 10
      : 0;

  const agingDistribution: DocumentApprovalAgingDistribution = {
    bucket0To3: 0,
    bucket4To7: 0,
    bucket8To14: 0,
    bucket15Plus: 0,
  };

  const reviewerMap = new Map<
    string,
    {
      reviewerId?: string | null;
      reviewerName?: string | null;
      reviewerRole?: string | null;
      totalPending: number;
      delayedCount: number;
      totalDaysPending: number;
    }
  >();

  for (const app of pendingApprovals) {
    const daysPending = calculateDaysDifference(app.createdAt, now);

    if (daysPending <= 3) agingDistribution.bucket0To3++;
    else if (daysPending <= 7) agingDistribution.bucket4To7++;
    else if (daysPending <= 14) agingDistribution.bucket8To14++;
    else agingDistribution.bucket15Plus++;

    const key = app.reviewerId || app.reviewerRole || "unassigned";
    const entry = reviewerMap.get(key) || {
      reviewerId: app.reviewerId || null,
      reviewerName: app.reviewer?.name || null,
      reviewerRole: app.reviewerRole || "Unassigned",
      totalPending: 0,
      delayedCount: 0,
      totalDaysPending: 0,
    };

    entry.totalPending++;
    if (daysPending > 7) entry.delayedCount++;
    entry.totalDaysPending += daysPending;
    reviewerMap.set(key, entry);
  }

  const reviewerBottlenecks: ReviewerBottleneckItem[] = Array.from(
    reviewerMap.values(),
  )
    .map((data) => ({
      reviewerId: data.reviewerId,
      reviewerName: data.reviewerName,
      reviewerRole: data.reviewerRole,
      totalPending: data.totalPending,
      delayedCount: data.delayedCount,
      avgDaysPending:
        data.totalPending > 0
          ? Math.round((data.totalDaysPending / data.totalPending) * 10) / 10
          : 0,
    }))
    .sort((a, b) => b.totalPending - a.totalPending);

  const summary: DocumentApprovalBottleneckSummary = {
    totalPendingCount: pendingApprovals.length,
    totalResolvedCount: resolvedApprovals.length,
    avgTurnaroundDays,
    targetTurnaroundDays: DEFAULT_TARGET_REVIEW_DAYS,
    agingDistribution,
    reviewerBottlenecks,
  };

  return { data: { summary } };
};

export const remindPendingApprovals = async (
  tenantId: string,
  projectId?: string,
) => {
  const now = new Date();

  const where: Record<string, unknown> = {
    tenantId,
    deletedAt: null,
    status: "pending",
  };

  if (projectId) {
    where.document = { projectId, deletedAt: null };
  }

  const pendingApprovals = await prisma.documentApproval.findMany({
    where,
    include: {
      document: { select: { id: true, name: true, projectId: true } },
      reviewer: { select: { id: true, name: true } },
    },
  });

  const stalledApprovals = pendingApprovals.filter(
    (a) => calculateDaysDifference(a.createdAt, now) >= 5,
  );

  if (stalledApprovals.length === 0) {
    return { data: { remindedCount: 0, totalPendingStalled: 0 } };
  }

  const admins = await prisma.tenantMembership.findMany({
    where: { tenantId, role: { in: ["owner", "admin", "manager"] } },
    select: { userId: true },
  });

  const baseUserIds = admins
    .map((a: { userId: string }) => a.userId)
    .filter((id): id is string => Boolean(id));

  let remindedCount = 0;

  for (const app of stalledApprovals) {
    const daysPending = calculateDaysDifference(app.createdAt, now);
    const userIds = Array.from(
      new Set([...baseUserIds, app.reviewerId, app.requestedBy]),
    ).filter((id): id is string => Boolean(id));

    if (userIds.length > 0) {
      await notifyUsers(prisma, {
        tenantId,
        userIds,
        type: "document_approval_reminder",
        title: `Pending Approval Reminder: ${app.document.name}`,
        message: `Document "${app.document.name}" (Version ${app.versionNumber}) is pending review by ${app.reviewer?.name || app.reviewerRole || "reviewer"} (${daysPending} days pending).`,
        link: app.document.projectId
          ? `/projects/${app.document.projectId}/documents`
          : "/documents",
        priority: daysPending >= 14 ? "urgent" : "high",
      });
      remindedCount++;
    }
  }

  return {
    data: { remindedCount, totalPendingStalled: stalledApprovals.length },
  };
};
