import type { PrismaClient, Prisma } from "@pillar/database";
import { Queue } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import { createRedisConnection } from "@/common/redis.js";

const connection = createRedisConnection();
// TYPE-CAST-REASON: BullMQ ConnectionOptions type mismatch with ioredis
export const backgroundQueue = new Queue("background-jobs", {
  connection: connection as unknown as ConnectionOptions,
});

interface NotificationPreferenceFlags {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  digestFrequency: string;
  notifyTaskAssigned: boolean;
  notifyRfiAssigned: boolean;
  notifyRfiResponse: boolean;
  notifyProjectUpdates: boolean;
  notifyBudgetAlerts: boolean;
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
};

export type NotificationPreferenceKey =
  | "notifyTaskAssigned"
  | "notifyRfiAssigned"
  | "notifyRfiResponse"
  | "notifyProjectUpdates"
  | "notifyBudgetAlerts";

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
  await backgroundQueue.add("process-notifications", input, {
    removeOnComplete: true,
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

  if (data.length === 0) return { sent: 0 };

  await prisma.notification.createMany({ data });

  // Publish to Redis for SSE real-time updates
  const { redis } = await import("@/common/redis.js");
  const promises = uniqueUserIds.map((userId) =>
    redis.publish(
      `user:notifications:${userId}`,
      JSON.stringify({ type: "NEW_NOTIFICATION" }),
    ),
  );
  await Promise.allSettled(promises);

  return { sent: data.length };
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
