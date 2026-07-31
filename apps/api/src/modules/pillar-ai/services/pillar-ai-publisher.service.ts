import { prisma } from "@pillar/database";
import { pillarAIQueue } from "@/common/queues.js";
import { logger } from "@/common/logger.js";
import { pillarAIConfig } from "@pillar/config";
import { randomUUID } from "node:crypto";
import type { DomainEventType } from "@pillar/shared";

function classifyMutation(
  model: string,
  operation: string,
  data: Record<string, unknown>,
): DomainEventType | null {
  if (!["create", "update"].includes(operation)) return null;

  switch (model) {
    case "Task": {
      const status = (data.status as string) || "";
      if (["delayed", "blocked"].includes(status)) return "TASK_DELAYED";
      return null;
    }
    case "PurchaseOrder": {
      const status = (data.status as string) || "";
      if (["delayed", "backordered", "cancelled"].includes(status))
        return "PO_STATUS_CHANGED";
      return null;
    }
    case "BudgetItem": {
      const actual = Number(data.actualCost || data.spentCost || 0);
      const estimated = Number(data.estimatedCost || data.budgetedCost || 0);
      const status = (data.status as string) || "";
      if (status === "over_budget" || (estimated > 0 && actual > estimated))
        return "BUDGET_OVERRUN";
      return null;
    }
    case "RFI": {
      const status = (data.status as string) || "";
      const dueDate = data.dueDate ? new Date(data.dueDate as string) : null;
      if (
        dueDate &&
        dueDate < new Date() &&
        !["closed", "void", "answered"].includes(status)
      ) {
        return "RFI_OVERDUE";
      }
      return null;
    }
    case "SafetyIncident": {
      const severity = (data.severity as string) || "";
      if (["high", "critical", "severe"].includes(severity.toLowerCase()))
        return "SAFETY_INCIDENT_REPORTED";
      return null;
    }
    case "ChangeOrder": {
      if ((data.status as string) === "approved")
        return "CHANGE_ORDER_APPROVED";
      return null;
    }
    case "Inspection": {
      if ((data.result as string) === "failed") return "INSPECTION_FAILED";
      return null;
    }
    case "Permit": {
      const expiresAt = data.expiresAt
        ? new Date(data.expiresAt as string)
        : null;
      if (
        expiresAt &&
        Math.ceil((expiresAt.getTime() - Date.now()) / 86400000) <= 30
      ) {
        return "PERMIT_EXPIRING";
      }
      return null;
    }
    default:
      return null;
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

  const eventType = classifyMutation(model, operation, data);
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
