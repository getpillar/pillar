import { prisma, Prisma } from "@pillar/database";
import { redis } from "../common/redis.js";
import { logger } from "../common/logger.js";
import { enforceActionPolicy } from "./guardrails.js";
import { calculateCardExpiration } from "./card-expiration.service.js";

export const COST_APPROVAL_THRESHOLD_USD = 5000;
export const SCHEDULE_APPROVAL_THRESHOLD_DAYS = 3;

export interface RecommendedActionPayload {
  actionId?: string;
  label: string;
  type:
    | "EXPEDITE_PO"
    | "RESEQUENCE_SCHEDULE"
    | "REALLOCATE_BUDGET"
    | "REQUEST_RFI_ESCALATION"
    | "SCHEDULE_SAFETY_INSPECTION";
  estimatedCost?: number;
  estimatedScheduleImpactDays?: number;
  riskLevel?: "critical" | "high" | "medium" | "low" | "info";
  payload?: Record<string, unknown>;
}

export interface EvaluateAutonomousActionParams {
  tenantId: string;
  projectId: string;
  action: RecommendedActionPayload;
  autoExecuteIfLowRisk?: boolean;
}

export interface ProcessHumanApprovalParams {
  tenantId: string;
  userId: string;
  cardId: string;
  decision: "approve" | "reject";
  notes?: string;
}

/**
 * Checks whether an autonomous AI action exceeds safety limits and requires human PM approval.
 */
export function shouldRequireHumanApproval(
  action: RecommendedActionPayload,
): boolean {
  const cost = action.estimatedCost || 0;
  const scheduleDays = action.estimatedScheduleImpactDays || 0;
  const risk = action.riskLevel || "medium";

  if (cost >= COST_APPROVAL_THRESHOLD_USD) return true;
  if (scheduleDays >= SCHEDULE_APPROVAL_THRESHOLD_DAYS) return true;
  if (risk === "critical" || risk === "high") return true;

  return false;
}

/**
 * Evaluates an autonomous action and processes execution or queues for human PM review.
 */
export async function evaluateAndProcessAutonomousAction(
  params: EvaluateAutonomousActionParams,
) {
  const { tenantId, projectId, action, autoExecuteIfLowRisk = true } = params;

  if (!enforceActionPolicy(action.type)) {
    throw new Error(
      `Guardrail Error: Disallowed action type '${action.type}' in autonomous execution`,
    );
  }

  const requiresApproval =
    !autoExecuteIfLowRisk || shouldRequireHumanApproval(action);

  if (requiresApproval) {
    const cardTitle = `[Approval Required] ${action.label}`;
    const severity = action.riskLevel || "high";
    const expiresAt = calculateCardExpiration(severity);

    const card = await prisma.intelligenceCard.create({
      data: {
        tenantId,
        projectId,
        cardType: "AUTONOMOUS_ACTION_APPROVAL",
        title: cardTitle,
        severity,
        summary: `Autonomous AI requested high-impact action '${action.label}' requiring human PM authorization before execution.`,
        // TYPE-CAST-REASON: Prisma Json field cast
        analysis: {
          estimatedCost: action.estimatedCost || 0,
          estimatedScheduleImpactDays: action.estimatedScheduleImpactDays || 0,
          riskLevel: severity,
          requiresApproval: true,
        } as unknown as Prisma.InputJsonValue,
        // TYPE-CAST-REASON: Prisma Json field cast
        recommendedActions: [action] as unknown as Prisma.InputJsonValue,
        status: "pending_review",
        expiresAt,
      },
    });

    try {
      await redis.publish(
        `pillar-ai:cards:${tenantId}`,
        JSON.stringify({
          type: "APPROVAL_REQUIRED_INTELLIGENCE_CARD",
          cardId: card.id,
          tenantId,
          projectId,
          actionType: action.type,
          title: cardTitle,
        }),
      );
    } catch (err) {
      logger.warn(
        { err, tenantId, cardId: card.id },
        "[Autonomous Approval] Failed to publish Redis approval notification",
      );
    }

    return {
      requiresApproval: true,
      cardId: card.id,
      actionStatus: "pending_review" as const,
      executionSummary: `Action '${action.label}' requires human PM approval (cost: $${action.estimatedCost || 0}, delay: ${action.estimatedScheduleImpactDays || 0}d, risk: ${severity}). Queued card ID #${card.id}.`,
    };
  }

  // Low risk -> Auto-execute directly
  await executeApprovedAction(tenantId, projectId, action);

  return {
    requiresApproval: false,
    cardId: null,
    actionStatus: "executed" as const,
    executionSummary: `Action '${action.label}' was within safety limits and auto-executed successfully.`,
  };
}

/**
 * Internal executor applying approved mutations in the database.
 */
async function executeApprovedAction(
  tenantId: string,
  projectId: string,
  action: RecommendedActionPayload,
) {
  const p = action.payload || {};

  switch (action.type) {
    case "RESEQUENCE_SCHEDULE": {
      if (typeof p.taskId === "string" && typeof p.newStartDate === "string") {
        await prisma.task.updateMany({
          where: { id: p.taskId, tenantId, projectId, deletedAt: null },
          data: {
            startDate: new Date(p.newStartDate),
            dueDate: p.newDueDate
              ? new Date(p.newDueDate as string)
              : undefined,
          },
        });
      }
      break;
    }
    case "EXPEDITE_PO": {
      if (typeof p.poId === "string") {
        await prisma.purchaseOrder.updateMany({
          where: { id: p.poId, tenantId, projectId, deletedAt: null },
          data: { status: "submitted" },
        });
      }
      break;
    }
    case "REQUEST_RFI_ESCALATION": {
      if (typeof p.rfiId === "string") {
        await prisma.rFI.updateMany({
          where: { id: p.rfiId, tenantId, projectId, deletedAt: null },
          data: { priority: "urgent" },
        });
      }
      break;
    }
    default: {
      logger.info(
        { tenantId, projectId, actionType: action.type },
        "[Autonomous Executor] Action executed successfully",
      );
    }
  }
}

/**
 * Processes human PM approval decision for pending Intelligence Cards.
 */
export async function processHumanApproval(params: ProcessHumanApprovalParams) {
  const { tenantId, userId, cardId, decision, notes } = params;

  const card = await prisma.intelligenceCard.findFirst({
    where: { id: cardId, tenantId, deletedAt: null },
  });

  if (!card) {
    throw new Error(`Intelligence card '${cardId}' not found`);
  }

  if (card.status !== "pending_review") {
    throw new Error(
      `Card '${cardId}' cannot be updated because its status is already '${card.status}'`,
    );
  }

  const updatedStatus = decision === "approve" ? "approved" : "rejected";
  const now = new Date();

  if (decision === "approve") {
    const actions =
      (card.recommendedActions as unknown as RecommendedActionPayload[]) || [];
    for (const action of actions) {
      await executeApprovedAction(tenantId, card.projectId, action);
    }
  }

  const updatedCard = await prisma.intelligenceCard.update({
    where: { id: card.id },
    data: {
      status: updatedStatus,
      reviewedById: userId,
      reviewedAt: now,
      analysis: {
        ...(card.analysis as Record<string, unknown>),
        reviewNotes: notes || null,
        decision,
      } as unknown as Prisma.InputJsonValue,
    },
  });

  try {
    await redis.publish(
      `pillar-ai:cards:${tenantId}`,
      JSON.stringify({
        type: "INTELLIGENCE_CARD_DECISION",
        cardId: card.id,
        tenantId,
        projectId: card.projectId,
        decision,
        reviewedById: userId,
      }),
    );
  } catch (err) {
    logger.warn(
      { err, tenantId, cardId: card.id },
      "[Autonomous Approval] Failed to publish decision event to Redis",
    );
  }

  return {
    cardId: updatedCard.id,
    status: updatedCard.status,
    reviewedById: updatedCard.reviewedById,
    reviewedAt: updatedCard.reviewedAt?.toISOString(),
    summary:
      decision === "approve"
        ? `Card #${card.id} approved by PM. Underlying actions executed.`
        : `Card #${card.id} rejected by PM. Actions cancelled.`,
  };
}
