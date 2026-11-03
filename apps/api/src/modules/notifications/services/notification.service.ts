import { prisma } from "@pillar/database";
import type { NotificationPreference } from "@pillar/database";
import { ensureNotificationPreference } from "@/common/integrations/notifications.js";
import { randomBytes } from "node:crypto";
import { redis, createRedisConnection } from "@/common/redis.js";
import type {
  ReplaceNotificationPreference,
  PatchNotificationPreference,
} from "../schemas/notification.schema.js";

export const getNotifications = async (
  tenantId: string,
  userId: string,
  query: { status?: string; priority?: string; page: number; limit: number },
) => {
  const { status, priority, page, limit } = query;

  const where: Record<string, unknown> = { tenantId, userId };
  if (status === "unread") where.isRead = false;
  if (status === "read") where.isRead = true;
  if (priority) where.priority = priority;

  const [items, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.notification.count({ where }),
  ]);

  return {
    data: {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    },
  };
};

export const getUnreadCount = async (tenantId: string, userId: string) => {
  const count = await prisma.notification.count({
    where: { tenantId, userId, isRead: false },
  });

  return { data: { count } };
};

export const markAsRead = async (
  id: string,
  tenantId: string,
  userId: string,
) => {
  const result = await prisma.notification.updateMany({
    where: { id, tenantId, userId, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });

  if (result.count === 0) {
    const existing = await prisma.notification.findFirst({
      where: { id, tenantId, userId },
      select: { id: true, isRead: true },
    });

    if (existing && existing.isRead) {
      return { data: true };
    }

    return { error: "NOT_FOUND" };
  }

  return { data: true };
};

export const markAllAsRead = async (tenantId: string, userId: string) => {
  await prisma.notification.updateMany({
    where: { tenantId, userId, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });

  return { data: true };
};

export const getPreferences = async (
  tenantId: string,
  userId: string,
): Promise<{ data: NotificationPreference }> => {
  const preference = await ensureNotificationPreference(
    prisma,
    tenantId,
    userId,
  );
  return { data: preference };
};

export const updatePreferences = async (
  tenantId: string,
  userId: string,
  updates: PatchNotificationPreference,
): Promise<{ data: NotificationPreference }> => {
  const preference = await prisma.notificationPreference.upsert({
    where: { tenantId_userId: { tenantId, userId } },
    create: { tenantId, userId, ...updates },
    update: updates,
  });

  return { data: preference };
};

export const replacePreferences = async (
  tenantId: string,
  userId: string,
  preferences: ReplaceNotificationPreference,
): Promise<{ data: NotificationPreference }> => {
  const preference = await prisma.notificationPreference.upsert({
    where: { tenantId_userId: { tenantId, userId } },
    create: { tenantId, userId, ...preferences },
    update: preferences,
  });

  return { data: preference };
};

export const resetPreferences = async (
  tenantId: string,
  userId: string,
): Promise<{ data: NotificationPreference }> => {
  const defaults = {
    inAppEnabled: true,
    emailEnabled: false,
    digestFrequency: "immediate",
    notifyTaskAssigned: true,
    notifyRfiAssigned: true,
    notifyRfiResponse: true,
    notifyProjectUpdates: true,
    notifyBudgetAlerts: true,
    notifyDocumentApproval: true,
    notifyChangeOrder: true,
    notifySafetyIncident: true,
    notifyEquipmentStatus: true,
    notifySubmittalWorkflow: true,
  };

  const preference = await prisma.notificationPreference.upsert({
    where: { tenantId_userId: { tenantId, userId } },
    create: { tenantId, userId, ...defaults },
    update: defaults,
  });

  return { data: preference };
};

export const verifyUserMembership = async (
  tenantId: string,
  userId: string,
): Promise<boolean> => {
  const membership = await prisma.tenantMembership.findFirst({
    where: { tenantId, userId },
    select: { id: true },
  });

  return Boolean(membership);
};

export const getMissedNotifications = async (
  tenantId: string,
  userId: string,
  lastEventId?: string,
) => {
  if (!lastEventId) {
    return [];
  }

  const lastNotification = await prisma.notification.findFirst({
    where: { id: lastEventId, tenantId, userId },
    select: { createdAt: true },
  });

  if (!lastNotification) {
    return [];
  }

  const missed = await prisma.notification.findMany({
    where: {
      tenantId,
      userId,
      createdAt: { gt: lastNotification.createdAt },
    },
    orderBy: { createdAt: "asc" },
    take: 50,
  });

  return missed;
};

export const generateStreamTicket = async (authHeader: string) => {
  const ticket = randomBytes(32).toString("hex");
  await redis.set(`ticket:${ticket}`, authHeader, "EX", 30);
  return { ticket };
};

export const consumeStreamTicket = async (ticket: string) => {
  const authHeader = await redis.get(`ticket:${ticket}`);
  if (authHeader) {
    await redis.del(`ticket:${ticket}`);
  }
  return authHeader;
};

export const createNotificationSubscriber = () => {
  return createRedisConnection();
};
