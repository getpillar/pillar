import { prisma, Prisma } from "@pillar/database";
import { pillarAIQueue } from "@/common/queues.js";
import { logger } from "@/common/logger.js";
import { pillarAIConfig } from "@pillar/config";
import { randomUUID } from "node:crypto";
import { classifyMutation } from "@pillar/shared";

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

  const eventId = `evt_${randomUUID()}`;
  const projectId = (data.projectId as string) || undefined;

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
