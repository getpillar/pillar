import { prisma } from "@pillar/database";
import { notificationsQueue } from "../common/queues.js";
import { redis } from "../common/redis.js";
import { logger } from "../common/logger.js";

export type NotificationPriority = "urgent" | "high" | "normal" | "low";

export interface CardNotificationDispatchParams {
  tenantId: string;
  projectId?: string | null;
  cardId: string;
  title: string;
  summary: string;
  severity: "critical" | "high" | "medium" | "low" | "info" | string;
  cardType?: string;
  actionType?: string;
  isApprovalRequired?: boolean;
}

export interface CardNotificationDispatchResult {
  queued: boolean;
  recipientCount: number;
  priority: NotificationPriority;
  cardId: string;
  directFallback?: boolean;
  reason?: string;
}

/**
 * Maps Intelligence Card severity to system notification priority.
 * - critical -> urgent
 * - high -> high
 * - medium -> normal
 * - low / info -> low
 */
export function mapSeverityToPriority(severity: string): NotificationPriority {
  switch (severity?.toLowerCase()) {
    case "critical":
      return "urgent";
    case "high":
      return "high";
    case "medium":
      return "normal";
    case "low":
    case "info":
      return "low";
    default:
      return "normal";
  }
}

/**
 * Resolves stakeholder user IDs for an Intelligence Card:
 * 1. Tenant members with roles: owner, admin, manager
 * 2. Project creator (if projectId is provided and creator is assigned)
 */
export async function resolveCardNotificationRecipients(params: {
  tenantId: string;
  projectId?: string | null;
}): Promise<string[]> {
  const { tenantId, projectId } = params;

  // 1. Fetch relevant tenant management roles
  const members =
    (await prisma.tenantMembership.findMany({
      where: {
        tenantId,
        role: { in: ["owner", "admin", "manager"] },
      },
      select: { userId: true },
    })) || [];

  const recipientSet = new Set<string>(
    Array.isArray(members) ? members.map((m) => m?.userId).filter(Boolean) : [],
  );

  // 2. If project scoped, include the project creator
  if (projectId) {
    try {
      const project = await prisma.project.findFirst({
        where: { id: projectId, tenantId },
        select: { createdBy: true },
      });

      if (project?.createdBy) {
        recipientSet.add(project.createdBy);
      }
    } catch (err) {
      logger.warn(
        { err, tenantId, projectId },
        "[PillarAI Notification] Failed to look up project creator for notification recipients",
      );
    }
  }

  return Array.from(recipientSet);
}

/**
 * Dispatches proactive in-app and email notifications for newly created Intelligence Cards.
 * Queues to BullMQ 'notifications' queue for asynchronous processing, with automatic
 * resilient direct-in-app fallback if the queue service is temporarily unreachable.
 */
export async function dispatchIntelligenceCardNotification(
  params: CardNotificationDispatchParams,
): Promise<CardNotificationDispatchResult> {
  const {
    tenantId,
    projectId,
    cardId,
    title,
    summary,
    severity,
    isApprovalRequired = false,
  } = params;

  const priority = mapSeverityToPriority(severity);
  const recipients = await resolveCardNotificationRecipients({
    tenantId,
    projectId,
  });

  if (recipients.length === 0) {
    logger.info(
      { tenantId, projectId, cardId },
      "[PillarAI Notification] No recipient stakeholders found for card notification",
    );
    return {
      queued: false,
      recipientCount: 0,
      priority,
      cardId,
      reason: "no_recipients",
    };
  }

  const notifType = isApprovalRequired
    ? "intelligence_card_approval"
    : "intelligence_card";

  const notifTitle = isApprovalRequired
    ? `[AI Approval Required] ${title}`
    : `[AI Alert] ${title}`;

  const notifMessage = summary || title;

  const link = projectId
    ? `/projects/${projectId}/pillar-ai`
    : "/pillar-ai/cards";

  const notifyInput = {
    tenantId,
    userIds: recipients,
    type: notifType,
    title: notifTitle,
    message: notifMessage,
    link,
    priority,
    preferenceKey: "notifyProjectUpdates" as const,
  };

  try {
    // Primary path: Enqueue to BullMQ notifications queue (handled by apps/api worker)
    await notificationsQueue.add("process-notifications", notifyInput, {
      removeOnComplete: true,
      attempts: 3,
      backoff: { type: "exponential", delay: 1000 },
      removeOnFail: { count: 100 },
    });

    logger.info(
      {
        cardId,
        tenantId,
        recipientCount: recipients.length,
        priority,
        notifType,
      },
      "[PillarAI Notification] Queued intelligence card notification job",
    );

    return {
      queued: true,
      recipientCount: recipients.length,
      priority,
      cardId,
      directFallback: false,
    };
  } catch (queueErr) {
    logger.warn(
      { queueErr, cardId, tenantId },
      "[PillarAI Notification] BullMQ enqueue failed; executing resilient direct in-app delivery fallback",
    );

    // Resilient Fallback: Directly persist in-app notifications and trigger SSE
    try {
      const preferences =
        (await prisma.notificationPreference.findMany({
          where: { tenantId, userId: { in: recipients } },
        })) || [];
      const prefMap = new Map(
        Array.isArray(preferences) ? preferences.map((p) => [p.userId, p]) : [],
      );

      const eligibleUserIds = recipients.filter((uid) => {
        const pref = prefMap.get(uid);
        if (!pref) return true; // Default is inAppEnabled=true, notifyProjectUpdates=true
        return (
          pref.inAppEnabled !== false && pref.notifyProjectUpdates !== false
        );
      });

      if (eligibleUserIds.length > 0) {
        await Promise.all(
          eligibleUserIds.map((userId) =>
            prisma.notification.create({
              data: {
                tenantId,
                userId,
                type: notifType,
                title: notifTitle,
                message: notifMessage,
                link,
                priority,
              },
            }),
          ),
        );

        // Notify active frontend SSE clients
        const publishPromises = eligibleUserIds.map((userId) =>
          Promise.resolve(
            redis.publish(
              `user:notifications:${userId}`,
              JSON.stringify({ type: "NEW_NOTIFICATION" }),
            ),
          ).catch(() => 0),
        );
        await Promise.allSettled(publishPromises);
      }

      return {
        queued: true,
        recipientCount: eligibleUserIds.length,
        priority,
        cardId,
        directFallback: true,
      };
    } catch (fallbackErr) {
      logger.error(
        { fallbackErr, cardId, tenantId },
        "[PillarAI Notification] Direct fallback notification failed",
      );
      return {
        queued: false,
        recipientCount: 0,
        priority,
        cardId,
        reason: "dispatch_failed",
      };
    }
  }
}
