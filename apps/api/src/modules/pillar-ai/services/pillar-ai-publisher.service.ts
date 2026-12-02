import { prisma, Prisma } from "@pillar/database";
import { pillarAIQueue } from "@/common/queues.js";
import { logger } from "@/common/logger.js";
import { redis } from "@/common/redis.js";
import { pillarAIConfig } from "@pillar/config";
import { randomUUID } from "node:crypto";
import { classifyMutation } from "@pillar/shared";

// In-memory sliding window fallback used only when Redis is unavailable or in tests
const recentEvents = new Map<string, number>();
const DEDUP_WINDOW_MS = 5_000; // 5-second deduplication window
const MAX_LOCAL_DEDUP_ENTRIES = 2000;

export function clearRecentEventsForTesting() {
  recentEvents.clear();
}

function cleanupExpiredDedupKeys(now: number) {
  if (recentEvents.size > 500) {
    for (const [key, timestamp] of recentEvents.entries()) {
      if (now - timestamp > DEDUP_WINDOW_MS) {
        recentEvents.delete(key);
      }
    }
  }
  while (recentEvents.size > MAX_LOCAL_DEDUP_ENTRIES) {
    const oldestKey = recentEvents.keys().next().value;
    if (oldestKey === undefined) break;
    recentEvents.delete(oldestKey);
  }
}

export async function classifyAndPublish(
  model: string,
  operation: string,
  data: Record<string, unknown> | null,
  tenantId?: string,
  userId?: string | null,
  oldData?: Record<string, unknown> | null,
) {
  if (!pillarAIConfig.enabled || !tenantId || !data) return;

  const eventType = classifyMutation(model, operation, oldData || null, data);
  if (!eventType) return;

  const projectId = (data.projectId as string) || undefined;
  const entityId =
    (data.id as string) ||
    (data.taskId as string) ||
    (data.poId as string) ||
    "generic";
  const dedupKey = `${tenantId}:${projectId || "none"}:${eventType}:${entityId}`;
  const now = Date.now();

  // Multi-tier deduplication (AI-1):
  // 1. Distributed Redis SETNX with 5s TTL across all API cluster nodes
  let isDuplicate = false;
  let usedDistributedDedup = false;
  try {
    if (redis.status === "ready" || redis.status === "connect") {
      const setNxResult = await redis.set(
        `dedup:ai:event:${dedupKey}`,
        "1",
        "EX",
        5,
        "NX",
      );
      usedDistributedDedup = true;
      if (!setNxResult) {
        isDuplicate = true;
      }
    }
  } catch {
    // Non-fatal: Fail open to local in-memory sliding window on Redis network errors
  }

  // 2. Local in-memory sliding window fallback only when Redis is unavailable
  if (!usedDistributedDedup) {
    cleanupExpiredDedupKeys(now);
    const lastSeen = recentEvents.get(dedupKey);
    if (lastSeen && now - lastSeen < DEDUP_WINDOW_MS) {
      isDuplicate = true;
    }
    recentEvents.set(dedupKey, now);
  }

  if (isDuplicate) {
    logger.debug(
      { dedupKey, eventType, tenantId },
      "[PillarAI Publisher] Skipping duplicate domain event burst within deduplication window (AI-1)",
    );
    return;
  }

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

    // 2. Non-blocking async queue dispatch with deterministic jobId for queue-level deduplication (AI-1)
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
          jobId: eventId,
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          removeOnComplete: true,
          removeOnFail: { count: 100 },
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
