import { prisma } from "@pillar/database";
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
    // 1. Transactional Outbox Record
    await prisma.domainEventOutbox.create({
      data: {
        eventId,
        eventType,
        tenantId,
        projectId,
        payload: JSON.parse(JSON.stringify(data)),
        status: "pending",
      },
    });

    // 2. Enqueue BullMQ job for apps/ai worker
    await pillarAIQueue.add(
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
    );

    logger.info(
      `[PillarAI Publisher] Published event ${eventId} (${eventType}) for tenant ${tenantId}`,
    );
  } catch (e) {
    logger.error(
      `[PillarAI Publisher] Failed to publish event for ${model}: ${e}`,
    );
  }
}
