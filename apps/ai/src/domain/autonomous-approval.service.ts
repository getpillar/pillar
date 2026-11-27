import { prisma, Prisma } from "@pillar/database";
import { redis } from "../common/redis.js";
import { logger } from "../common/logger.js";
import { enforceActionPolicy } from "./guardrails.js";
import { calculateCardExpiration } from "./card-expiration.service.js";
import { dispatchIntelligenceCardNotification } from "./intelligence-card-notification.service.js";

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
  userId?: string;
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
  const {
    tenantId,
    projectId,
    action,
    autoExecuteIfLowRisk = true,
    userId,
  } = params;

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

    // Proactive enterprise notification dispatch (in-app and email)
    await dispatchIntelligenceCardNotification({
      tenantId,
      projectId,
      cardId: card.id,
      title: cardTitle,
      summary: card.summary,
      severity,
      cardType: "AUTONOMOUS_ACTION_APPROVAL",
      actionType: action.type,
      isApprovalRequired: true,
    });

    return {
      requiresApproval: true,
      cardId: card.id,
      actionStatus: "pending_review" as const,
      executionSummary: `Action '${action.label}' requires human PM approval (cost: $${action.estimatedCost || 0}, delay: ${action.estimatedScheduleImpactDays || 0}d, risk: ${severity}). Queued card ID #${card.id}.`,
    };
  }

  // Low risk -> Auto-execute directly
  await executeApprovedAction(tenantId, projectId, action, userId);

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
export async function executeApprovedAction(
  tenantId: string,
  projectId: string,
  action: RecommendedActionPayload,
  userId?: string,
  tx?: Prisma.TransactionClient,
) {
  const db = tx ?? prisma;
  const p = action.payload || {};

  switch (action.type) {
    case "RESEQUENCE_SCHEDULE": {
      if (typeof p.taskId === "string" && typeof p.newStartDate === "string") {
        await db.task.updateMany({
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
        await db.purchaseOrder.updateMany({
          where: { id: p.poId, tenantId, projectId, deletedAt: null },
          data: { status: "submitted" },
        });
      }
      break;
    }
    case "REQUEST_RFI_ESCALATION": {
      if (typeof p.rfiId === "string") {
        await db.rFI.updateMany({
          where: { id: p.rfiId, tenantId, projectId, deletedAt: null },
          data: { priority: "urgent" },
        });
      }
      break;
    }
    case "REALLOCATE_BUDGET": {
      const transferAmount = Number(
        p.amount ?? p.transferAmount ?? action.estimatedCost ?? 0,
      );

      let fromId =
        (p.fromBudgetItemId as string) || (p.sourceBudgetItemId as string);
      let toId =
        (p.toBudgetItemId as string) || (p.targetBudgetItemId as string);

      // If budget item IDs were not directly provided in payload, attempt resolution by category / role
      if (!fromId) {
        const contingencyItem = await db.budgetItem.findFirst({
          where: {
            tenantId,
            projectId,
            deletedAt: null,
            OR: [
              { category: { contains: "contingency", mode: "insensitive" } },
              { description: { contains: "contingency", mode: "insensitive" } },
              { category: { contains: "reserve", mode: "insensitive" } },
            ],
          },
          select: { id: true },
        });
        if (contingencyItem) {
          fromId = contingencyItem.id;
        }
      }

      if (!toId) {
        const targetItem = await db.budgetItem.findFirst({
          where: {
            tenantId,
            projectId,
            deletedAt: null,
            id: fromId ? { not: fromId } : undefined,
          },
          orderBy: { actualCost: "desc" },
          select: { id: true },
        });
        if (targetItem) {
          toId = targetItem.id;
        }
      }

      // If both source and target budget items exist, execute atomic transfer & budget adjustment
      if (fromId && toId && transferAmount > 0) {
        const transferNumber = `BT-${Date.now().toString(36).toUpperCase()}`;

        const performBudgetTransfer = async (
          client: Prisma.TransactionClient | typeof prisma,
        ) => {
          const srcItem = await client.budgetItem.findFirst({
            where: { id: fromId, tenantId, projectId, deletedAt: null },
          });

          if (srcItem) {
            await client.budgetItem.update({
              where: { id: fromId },
              data: {
                estimatedCost: { decrement: transferAmount },
              },
            });
          }

          const destItem = await client.budgetItem.findFirst({
            where: { id: toId, tenantId, projectId, deletedAt: null },
          });

          if (destItem) {
            await client.budgetItem.update({
              where: { id: toId },
              data: {
                estimatedCost: { increment: transferAmount },
              },
            });
          }

          await client.budgetTransfer.create({
            data: {
              tenantId,
              projectId,
              transferNumber,
              fromBudgetItemId: fromId,
              toBudgetItemId: toId,
              amount: new Prisma.Decimal(transferAmount),
              reason:
                (p.reason as string) ||
                action.label ||
                "AI Autonomous Budget Reallocation",
              status: "approved",
              requestedById: userId || (p.userId as string) || "pillar-ai",
              approvedById: userId || (p.userId as string) || "pillar-ai",
              approvedAt: new Date(),
            },
          });

          // Record in financial ledger for complete accounting audit trail
          await client.financialLedgerRecord.create({
            data: {
              tenantId,
              projectId,
              entryType: "DEBIT",
              sourceCategory: "AI_HITL_ACTION",
              sourceId: action.actionId || transferNumber,
              amount: new Prisma.Decimal(transferAmount),
              description: `AI Reallocated Budget: ${action.label} (From ${fromId} to ${toId})`,
              recordedBy: userId || null,
            },
          });
        };

        if (tx) {
          await performBudgetTransfer(tx);
        } else {
          await prisma.$transaction(performBudgetTransfer);
        }

        logger.info(
          {
            tenantId,
            projectId,
            actionType: action.type,
            fromBudgetItemId: fromId,
            toBudgetItemId: toId,
            amount: transferAmount,
          },
          "[Autonomous Executor] Successfully executed budget reallocation",
        );
      } else if (transferAmount > 0) {
        // Fallback if specific line items aren't mapped yet: audit in financial ledger
        await db.financialLedgerRecord.create({
          data: {
            tenantId,
            projectId,
            entryType: "DEBIT",
            sourceCategory: "AI_HITL_ACTION",
            sourceId: action.actionId || `reallocate-${Date.now()}`,
            amount: new Prisma.Decimal(transferAmount),
            description: `Executed AI Action: ${action.label}`,
            recordedBy: userId || null,
          },
        });

        logger.info(
          {
            tenantId,
            projectId,
            actionType: action.type,
            amount: transferAmount,
          },
          "[Autonomous Executor] Budget reallocation recorded in financial ledger",
        );
      }
      break;
    }
    case "SCHEDULE_SAFETY_INSPECTION": {
      const scheduledDate = p.scheduledDate
        ? new Date(p.scheduledDate as string)
        : new Date(Date.now() + 86400000); // default to tomorrow

      const rawTitle = (p.title as string) || action.label;
      const inspectionTitle = rawTitle.startsWith("[Safety Inspection]")
        ? rawTitle
        : `[Safety Inspection] ${rawTitle}`;
      const priority =
        action.riskLevel === "critical" || action.riskLevel === "high"
          ? "urgent"
          : "high";

      // 1. Create a schedule task for the project timeline / Gantt
      const task = await db.task.create({
        data: {
          tenantId,
          projectId,
          title: inspectionTitle,
          description:
            (p.description as string) ||
            `Safety inspection scheduled via AI autonomous action: ${action.label}`,
          status: "pending",
          priority,
          startDate: scheduledDate,
          dueDate: scheduledDate,
          assignedTo:
            (p.assignedTo as string) || (p.inspectorId as string) || undefined,
        },
      });

      // 2. If a valid user creator exists or can be resolved, also record a formal Compliance Inspection
      let creatorId: string | undefined =
        userId || (p.userId as string | undefined);
      if (!creatorId) {
        const ownerMember = await db.tenantMembership.findFirst({
          where: { tenantId, role: { in: ["owner", "admin"] } },
          select: { userId: true },
        });
        creatorId = ownerMember?.userId;
      }

      if (creatorId) {
        const inspectionNumber = `INS-${Date.now().toString(36).toUpperCase()}`;
        await db.inspection.create({
          data: {
            tenantId,
            projectId,
            inspectionNumber,
            inspectionType: (p.inspectionType as string) || "safety",
            title: (p.title as string) || action.label,
            description:
              (p.description as string) ||
              `Safety inspection created via AI autonomous action '${action.label}'. Linked schedule task ID: ${task.id}`,
            status: "scheduled",
            scheduledDate,
            createdBy: creatorId,
            inspectorId: (p.inspectorId as string) || undefined,
            location: (p.location as string) || undefined,
          },
        });
      }

      logger.info(
        {
          tenantId,
          projectId,
          actionType: action.type,
          taskId: task.id,
          scheduledDate,
        },
        "[Autonomous Executor] Successfully scheduled safety inspection task and inspection record",
      );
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
 * Wraps status transition and action execution in a strict serializable transaction
 * with atomic status transition to prevent race conditions, duplicate executions,
 * and partial state updates.
 */
export async function processHumanApproval(params: ProcessHumanApprovalParams) {
  const { tenantId, userId, cardId, decision, notes } = params;

  return await prisma.$transaction(
    async (tx) => {
      // 1. Fetch card within the transaction and verify existence
      const card = await tx.intelligenceCard.findFirst({
        where: { id: cardId, tenantId },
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

      // 2. Perform atomic status transition (UPDATE ... WHERE id = $id AND status = 'pending_review')
      // This immediately acquires a row-level exclusive lock in PostgreSQL and guarantees that concurrent
      // requests will see count = 0 and fail rather than executing duplicate mutations.
      const updateResult = await tx.intelligenceCard.updateMany({
        where: {
          id: card.id,
          tenantId,
          status: "pending_review",
        },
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

      if (updateResult.count === 0) {
        const currentCard = await tx.intelligenceCard.findFirst({
          where: { id: card.id, tenantId },
          select: { status: true },
        });
        throw new Error(
          `Card '${cardId}' cannot be updated because its status is already '${currentCard?.status ?? "updated"}'`,
        );
      }

      // 3. Execute approved actions within the same transaction (atomic with status update)
      if (decision === "approve") {
        const actions =
          (card.recommendedActions as unknown as RecommendedActionPayload[]) ||
          [];
        for (const action of actions) {
          await executeApprovedAction(
            tenantId,
            card.projectId,
            action,
            userId,
            tx,
          );
        }
      }

      // 4. Publish decision event to Redis after successful commit / inline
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
        cardId: card.id,
        status: updatedStatus,
        reviewedById: userId,
        reviewedAt: now.toISOString(),
        summary:
          decision === "approve"
            ? `Card #${card.id} approved by PM. Underlying actions executed.`
            : `Card #${card.id} rejected by PM. Actions cancelled.`,
      };
    },
    {
      isolationLevel:
        Prisma.TransactionIsolationLevel?.Serializable ??
        ("Serializable" as Prisma.TransactionIsolationLevel),
      timeout: 15000,
    },
  );
}
