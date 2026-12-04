import { prisma } from "@pillar/database";
import type { Prisma } from "@pillar/database";
import { logger } from "@/common/logger.js";
import {
  buildPaginationMeta,
  findActiveProject,
  normalizePagination,
} from "@/modules/projects/services/projects.util.js";
import {
  resolveRestrictedProjectIds,
  type ProjectAccessScope,
} from "@/plugins/rbac.plugin.js";
export function formatActivityDescription(
  action: string,
  entityType: string,
  entityName: string | null,
  changes: Record<string, object>,
): string {
  const name = entityName || entityType;
  const changedFields = Object.keys(changes);

  switch (action) {
    case "created":
      return `Created ${entityType} "${name}"`;
    case "updated":
      if (changedFields.length > 0) {
        return `Updated ${changedFields.join(", ")} on ${entityType} "${name}"`;
      }
      return `Updated ${entityType} "${name}"`;
    case "deleted":
      return `Deleted ${entityType} "${name}"`;
    case "completed":
      return `Completed ${entityType} "${name}"`;
    case "approved":
      return `Approved ${entityType} "${name}"`;
    case "rejected":
      return `Rejected ${entityType} "${name}"`;
    default:
      return `${action} ${entityType} "${name}"`;
  }
}

export const getProjectActivity = async (params: {
  projectId: string;
  tenantId: string;
  entityType?: string;
  action?: string;
  page?: string | number;
  limit?: string | number;
}) => {
  const { projectId, tenantId, entityType, action } = params;

  const project = await findActiveProject(projectId, tenantId);
  if (!project) {
    return { error: "NOT_FOUND" as const };
  }

  const { page, limit, skip } = normalizePagination(
    { page: params.page, limit: params.limit },
    { page: 1, limit: 50 },
  );

  const where: Prisma.ActivityLogWhereInput = {
    projectId,
    tenantId,
    deletedAt: null,
    ...(entityType && { entityType }),
    ...(action && { action }),
  };

  const [activities, total] = await Promise.all([
    prisma.activityLog.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { id: true, name: true, avatarUrl: true } },
      },
    }),
    prisma.activityLog.count({ where }),
  ]);

  return {
    data: {
      items: activities.map((a) => ({
        ...a,
        changes: a.changes as Record<string, unknown>,
        metadata: a.metadata as Record<string, unknown>,
      })),
      meta: buildPaginationMeta(page, limit, total),
    },
  };
};

export const getRecentTenantActivity = async (
  tenantId: string,
  limitOrOptions:
    | string
    | number
    | { page?: string | number; limit?: string | number } = "20",
  accessScope?: ProjectAccessScope,
) => {
  const paginationInput =
    typeof limitOrOptions === "object" && limitOrOptions !== null
      ? limitOrOptions
      : { page: 1, limit: limitOrOptions };
  const { page, limit, skip } = normalizePagination(paginationInput, {
    limit: 20,
  });

  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );

  const where: Prisma.ActivityLogWhereInput = {
    tenantId,
    deletedAt: null,
    ...(allowedProjectIds !== undefined && {
      projectId: { in: allowedProjectIds },
    }),
  };

  const [activities, total] = await Promise.all([
    prisma.activityLog.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { id: true, name: true, avatarUrl: true } },
        project: { select: { id: true, name: true } },
      },
    }),
    prisma.activityLog.count({ where }),
  ]);

  return {
    data: {
      items: activities.map((a) => ({
        ...a,
        changes: a.changes as Record<string, unknown>,
        description: formatActivityDescription(
          a.action,
          a.entityType,
          a.entityName,
          (a.changes as Record<string, object>) || {},
        ),
      })),
      meta: buildPaginationMeta(page, limit, total),
    },
  };
};

export const getEntityActivity = async (
  entityType: string,
  entityId: string,
  tenantId: string,
  options?: { page?: string | number; limit?: string | number },
  accessScope?: ProjectAccessScope,
) => {
  const { page, limit, skip } = normalizePagination(options, { limit: 50 });

  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );

  const where: Prisma.ActivityLogWhereInput = {
    entityType,
    entityId,
    tenantId,
    deletedAt: null,
    ...(allowedProjectIds !== undefined && {
      projectId: { in: allowedProjectIds },
    }),
  };

  const [activities, total] = await Promise.all([
    prisma.activityLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: { user: { select: { id: true, name: true, avatarUrl: true } } },
    }),
    prisma.activityLog.count({ where }),
  ]);

  return {
    data: {
      items: activities.map((a) => ({
        ...a,
        changes: a.changes as Record<string, unknown>,
      })),
      meta: buildPaginationMeta(page, limit, total),
    },
  };
};

export const getActivityStats = async (
  tenantId: string,
  days: string | number = "7",
  accessScope?: ProjectAccessScope,
) => {
  const parsedDays =
    typeof days === "number" ? days : Number.parseInt(String(days), 10);
  const clampedDays =
    Number.isFinite(parsedDays) && parsedDays > 0
      ? Math.min(365, Math.floor(parsedDays))
      : 7;

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - clampedDays);

  const allowedProjectIds = await resolveRestrictedProjectIds(
    tenantId,
    accessScope,
  );

  const where: Prisma.ActivityLogWhereInput = {
    tenantId,
    deletedAt: null,
    createdAt: { gte: startDate },
    ...(allowedProjectIds !== undefined && {
      projectId: { in: allowedProjectIds },
    }),
  };

  const [byAction, byEntityType, byUser, total] = await Promise.all([
    prisma.activityLog.groupBy({
      by: ["action"],
      where,
      _count: true,
    }),
    prisma.activityLog.groupBy({
      by: ["entityType"],
      where,
      _count: true,
    }),
    prisma.activityLog.groupBy({
      by: ["userId"],
      where,
      _count: true,
      orderBy: { _count: { userId: "desc" } },
      take: 10,
    }),
    prisma.activityLog.count({ where }),
  ]);

  const userIds = byUser.map((u) => u.userId);
  const users =
    userIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true },
        })
      : [];
  const userMap = new Map(users.map((u) => [u.id, u.name]));

  return {
    data: {
      total,
      byAction: byAction.map((a) => ({ action: a.action, count: a._count })),
      byEntityType: byEntityType.map((e) => ({
        entityType: e.entityType,
        count: e._count,
      })),
      byUser: byUser.map((u) => ({
        userId: u.userId,
        name: userMap.get(u.userId) || "Unknown",
        count: u._count,
      })),
    },
  };
};

export async function logActivity({
  tenantId,
  projectId,
  userId,
  action,
  entityType,
  entityId,
  entityName,
  changes,
  metadata,
  ipAddress,
  userAgent,
}: {
  tenantId: string;
  projectId?: string;
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  entityName?: string;
  changes?: Record<string, { old?: unknown; new?: unknown }>;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}) {
  try {
    await prisma.activityLog.create({
      data: {
        tenantId,
        projectId,
        userId,
        action,
        entityType,
        entityId,
        entityName,
        changes: (changes || {}) as Prisma.InputJsonValue,
        metadata: (metadata || {}) as Prisma.InputJsonValue,
        ipAddress,
        userAgent,
      },
    });
  } catch (error) {
    logger.error(error, "Failed to log activity:");
  }
}
