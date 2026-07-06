import { prisma } from "@pillar/database";
import type { Prisma } from "@pillar/database";
import { logger } from "../../../common/logger.js";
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
  page?: string;
  limit?: string;
}) => {
  const {
    projectId,
    tenantId,
    entityType,
    action,
    page = "1",
    limit = "50",
  } = params;

  const where = {
    projectId,
    tenantId,
    ...(entityType && { entityType }),
    ...(action && { action }),
  };

  const [activities, total] = await Promise.all([
    prisma.activityLog.findMany({
      where,
      skip: (parseInt(page) - 1) * parseInt(limit),
      take: Math.min(parseInt(limit), 100),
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
      meta: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        totalPages: Math.ceil(total / parseInt(limit)),
      },
    },
  };
};

export const getRecentTenantActivity = async (
  tenantId: string,
  limit = "20",
) => {
  const activities = await prisma.activityLog.findMany({
    where: { tenantId },
    take: Math.min(parseInt(limit), 100),
    orderBy: { createdAt: "desc" },
    include: {
      user: { select: { id: true, name: true, avatarUrl: true } },
      project: { select: { id: true, name: true } },
    },
  });

  return {
    data: activities.map((a) => ({
      ...a,
      changes: a.changes as Record<string, unknown>,
      description: formatActivityDescription(
        a.action,
        a.entityType,
        a.entityName,
        (a.changes as Record<string, object>) || {},
      ),
    })),
  };
};

export const getEntityActivity = async (
  entityType: string,
  entityId: string,
  tenantId: string,
) => {
  const activities = await prisma.activityLog.findMany({
    where: { entityType, entityId, tenantId },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { user: { select: { id: true, name: true, avatarUrl: true } } },
  });

  return {
    data: activities.map((a) => ({
      ...a,
      changes: a.changes as Record<string, unknown>,
    })),
  };
};

export const getActivityStats = async (tenantId: string, days = "7") => {
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - parseInt(days));

  const [byAction, byEntityType, byUser, total] = await Promise.all([
    prisma.activityLog.groupBy({
      by: ["action"],
      where: { tenantId, createdAt: { gte: startDate } },
      _count: true,
    }),
    prisma.activityLog.groupBy({
      by: ["entityType"],
      where: { tenantId, createdAt: { gte: startDate } },
      _count: true,
    }),
    prisma.activityLog.groupBy({
      by: ["userId"],
      where: { tenantId, createdAt: { gte: startDate } },
      _count: true,
      orderBy: { _count: { userId: "desc" } },
      take: 10,
    }),
    prisma.activityLog.count({
      where: { tenantId, createdAt: { gte: startDate } },
    }),
  ]);

  const userIds = byUser.map((u) => u.userId);
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, name: true },
  });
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
