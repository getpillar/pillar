import { prisma, Prisma } from "@pillar/database";
import { pillarAIQueue } from "@/common/queues.js";
import { logger } from "@/common/logger.js";
import { pillarAIConfig } from "@pillar/config";
import { randomUUID } from "node:crypto";
import { classifyMutation } from "@pillar/shared";

// In-memory sliding window cache to deduplicate event bursts on the same entity
const recentEvents = new Map<string, number>();
const DEDUP_WINDOW_MS = 5_000; // 5-second deduplication window

function cleanupExpiredDedupKeys(now: number) {
  if (recentEvents.size > 500) {
    for (const [key, timestamp] of recentEvents.entries()) {
      if (now - timestamp > DEDUP_WINDOW_MS) {
        recentEvents.delete(key);
      }
    }
  }
}

export async function classifyAndPublish(
  model: string,
  operation: string,
  data: Record<string, unknown> | null,
  tenantId?: string,
  userId?: string | null,
) {
  if (!pillarAIConfig.enabled || !tenantId || !data) return;

  const eventType = classifyMutation(model, operation, null, data);
  if (!eventType) return;

  const projectId = (data.projectId as string) || undefined;
  const entityId =
    (data.id as string) ||
    (data.taskId as string) ||
    (data.poId as string) ||
    "generic";
  const dedupKey = `${tenantId}:${projectId || "none"}:${eventType}:${entityId}`;
  const now = Date.now();

  cleanupExpiredDedupKeys(now);

  const lastSeen = recentEvents.get(dedupKey);
  if (lastSeen && now - lastSeen < DEDUP_WINDOW_MS) {
    logger.debug(
      { dedupKey, eventType, tenantId },
      "[PillarAI Publisher] Skipping duplicate domain event burst within deduplication window",
    );
    return;
  }

  recentEvents.set(dedupKey, now);

  const eventId = `evt_${randomUUID()}`;

  try {
    // 1. Transactional Outbox Record (Synchronous write to DB)
    // Optimized: Use structuredClone to avoid expensive JSON.parse(JSON.stringify()) double-serialization
    await prisma.domainEventOutbox.create({
      data: {
        eventId,
        eventType,
        tenantId,
        projectId,
        // TYPE-CAST-REASON: Prisma Json field accept InputJsonValue
        payload: structuredClone(data) as unknown as Prisma.InputJsonValue,
        status: "pending",
      },
    });

    // 2. Non-blocking async queue dispatch (Fire-and-forget BullMQ enqueue to unblock API caller)
    pillarAIQueue
      .add(
        "run-ai-analysis",
        {
          eventId,
          tenantId,
          projectId,
          eventType,
          userId: userId || null,
        },
        {
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          removeOnComplete: true,
        },
      )
      .then(() => {
        logger.info(
          { eventId, eventType, tenantId },
          "[PillarAI Publisher] Published event to background queue",
        );
      })
      .catch((err) => {
        logger.error(
          { err, eventId, eventType, tenantId },
          "[PillarAI Publisher] Failed non-blocking BullMQ enqueue for domain event",
        );
      });
  } catch (e) {
    logger.error(
      { err: e, model, tenantId },
      "[PillarAI Publisher] Failed to record domain event in outbox",
    );
  }
}
