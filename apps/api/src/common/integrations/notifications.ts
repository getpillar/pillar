import type { PrismaClient, Prisma } from "@pillar/database";
import { notificationsQueue } from "@/common/queues.js";

interface NotificationPreferenceFlags {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  digestFrequency: string;
  notifyTaskAssigned: boolean;
  notifyRfiAssigned: boolean;
  notifyRfiResponse: boolean;
  notifyProjectUpdates: boolean;
  notifyBudgetAlerts: boolean;
  notifyDocumentApproval: boolean;
  notifyChangeOrder: boolean;
  notifySafetyIncident: boolean;
  notifyEquipmentStatus: boolean;
  notifySubmittalWorkflow: boolean;
}

const defaultPreference: NotificationPreferenceFlags = {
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

export type NotificationPreferenceKey =
  | "notifyTaskAssigned"
  | "notifyRfiAssigned"
  | "notifyRfiResponse"
  | "notifyProjectUpdates"
  | "notifyBudgetAlerts"
  | "notifyDocumentApproval"
  | "notifyChangeOrder"
  | "notifySafetyIncident"
  | "notifyEquipmentStatus"
  | "notifySubmittalWorkflow";

type NotifyInput = {
  tenantId: string;
  actorId?: string;
  userIds: string[];
  type: string;
  title: string;
  message: string;
  link?: string;
  priority?: "low" | "normal" | "high" | "urgent";
  preferenceKey?: NotificationPreferenceKey;
};

export async function notifyUsers(
  _prisma: PrismaClient | Prisma.TransactionClient,
  input: NotifyInput,
) {
  await notificationsQueue.add("process-notifications", input, {
    removeOnComplete: true,
    removeOnFail: { count: 100 },
    attempts: 3,
    backoff: { type: "exponential", delay: 1000 },
  });
  return { queued: true };
}

export async function processNotificationsWork(
  prisma: PrismaClient,
  input: NotifyInput,
) {
  const uniqueUserIds = Array.from(
    new Set(input.userIds.filter(Boolean)),
  ).filter((id) => id && id !== input.actorId);

  if (uniqueUserIds.length === 0) return { sent: 0 };

  const preferences = await prisma.notificationPreference.findMany({
    where: { tenantId: input.tenantId, userId: { in: uniqueUserIds } },
  });
  const prefMap = new Map(preferences.map((pref) => [pref.userId, pref]));

  const data = uniqueUserIds.flatMap((userId) => {
    const rawPref = prefMap.get(userId);
    const pref: NotificationPreferenceFlags = rawPref
      ? { ...defaultPreference, ...rawPref }
      : defaultPreference;

    const allowEvent =
      !input.preferenceKey ||
      Boolean(pref[input.preferenceKey as keyof NotificationPreferenceFlags]);

    if (!pref.inAppEnabled || !allowEvent) {
      return [];
    }

    return [
      {
        tenantId: input.tenantId,
        userId,
        type: input.type,
        title: input.title,
        message: input.message,
        link: input.link,
        priority: input.priority || "normal",
      },
    ];
  });

  if (data.length === 0) return { sent: 0, emailsQueued: 0 };

  const users = await prisma.user.findMany({
    where: { id: { in: uniqueUserIds } },
    select: { id: true, email: true, name: true },
  });
  const userMap = new Map(users.map((u) => [u.id, u]));

  const createdNotifications = await Promise.all(
    data.map((item) => prisma.notification.create({ data: item })),
  );

  // Queue email notifications for users with emailEnabled
  const emailJobs = createdNotifications.flatMap((notif) => {
    const rawPref = prefMap.get(notif.userId);
    const pref: NotificationPreferenceFlags = rawPref
      ? { ...defaultPreference, ...rawPref }
      : defaultPreference;

    const allowEvent =
      !input.preferenceKey ||
      Boolean(pref[input.preferenceKey as keyof NotificationPreferenceFlags]);

    if (!pref.emailEnabled || !allowEvent) {
      return [];
    }

    const user = userMap.get(notif.userId);
    if (!user?.email) {
      return [];
    }

    return [
      {
        name: "send-email",
        data: {
          tenantId: input.tenantId,
          userId: notif.userId,
          notificationId: notif.id,
          to: user.email,
          recipientName: user.name,
          title: input.title,
          message: input.message,
          link: input.link,
          priority: input.priority || "normal",
        },
        opts: {
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          removeOnComplete: true,
          removeOnFail: { count: 100 },
        },
      },
    ];
  });

  if (emailJobs.length > 0) {
    await notificationsQueue.addBulk(emailJobs);
  }

  // Publish to Redis for SSE real-time updates
  const { redis } = await import("@/common/redis.js");
  const promises = uniqueUserIds.map((userId) =>
    redis.publish(
      `user:notifications:${userId}`,
      JSON.stringify({ type: "NEW_NOTIFICATION" }),
    ),
  );
  await Promise.allSettled(promises);

  return { sent: createdNotifications.length, emailsQueued: emailJobs.length };
}

export async function ensureNotificationPreference(
  prisma: PrismaClient,
  tenantId: string,
  userId: string,
) {
  return prisma.notificationPreference.upsert({
    where: { tenantId_userId: { tenantId, userId } },
    update: {},
    create: { tenantId, userId },
  });
}
