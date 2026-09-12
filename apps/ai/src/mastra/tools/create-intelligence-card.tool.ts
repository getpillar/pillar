import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { prisma, Prisma } from "@pillar/database";
import { redis } from "../../common/redis.js";
import {
  enforceActionPolicy,
  filterOutputContent,
  filterObjectContent,
} from "../../domain/guardrails.js";
import { calculateCardExpiration } from "../../domain/card-expiration.service.js";
import { dispatchIntelligenceCardNotification } from "../../domain/intelligence-card-notification.service.js";
import { logger } from "../../common/logger.js";
import { traceAsync } from "../../common/tracer.js";

const RecommendedActionSchema = z.object({
  actionId: z.string(),
  label: z.string(),
  type: z.enum([
    "EXPEDITE_PO",
    "RESEQUENCE_SCHEDULE",
    "REALLOCATE_BUDGET",
    "REQUEST_RFI_ESCALATION",
    "SCHEDULE_SAFETY_INSPECTION",
  ]),
  estimatedCost: z.number().default(0),
  estimatedScheduleImpactDays: z.number().default(0),
  riskLevel: z
    .enum(["critical", "high", "medium", "low", "info"])
    .default("medium"),
  payload: z.record(z.unknown()).default({}),
});

export const createIntelligenceCardTool = createTool({
  id: "create-intelligence-card",
  description:
    "Persist generated Intelligence Card in database and dispatch real-time Redis notification",
  inputSchema: z.object({
    tenantId: z.string().uuid(),
    projectId: z.string().uuid(),
    cardType: z.string(),
    title: z.string(),
    severity: z.enum(["critical", "high", "medium", "low", "info"]),
    summary: z.string(),
    analysis: z.record(z.unknown()),
    recommendedActions: z.array(RecommendedActionSchema),
    sourceEventId: z.string().optional(),
    expiresInDays: z.number().optional(),
  }),
  outputSchema: z.object({
    cardId: z.string(),
    status: z.string(),
    createdAt: z.string(),
    expiresAt: z.string().optional(),
  }),
  execute: async ({
    tenantId,
    projectId,
    cardType,
    title,
    severity,
    summary,
    analysis,
    recommendedActions,
    sourceEventId,
    expiresInDays,
  }) => {
    return traceAsync(
      {
        name: "tool-create-intelligence-card",
        attributes: {
          tenantId,
          projectId,
          cardType,
          severity,
          sourceEventId: sourceEventId || "none",
        },
      },
      async (span) => {
        // Guardrail Enforcement: Verify action types comply with security policy
        for (const action of recommendedActions) {
          if (!enforceActionPolicy(action.type)) {
            throw new Error(
              `Guardrail Error: Disallowed action type '${action.type}' in recommended actions`,
            );
          }
        }

        // Guardrail Output Content Filtering: Prevent PII & secrets leakage in cards
        const filteredTitleResult = filterOutputContent(title);
        const filteredSummaryResult = filterOutputContent(summary);
        const filteredAnalysisResult = filterObjectContent(analysis);

        const sanitizedTitle = filteredTitleResult.filteredText;
        const sanitizedSummary = filteredSummaryResult.filteredText;
        const sanitizedAnalysis = filteredAnalysisResult.filteredObj;

        if (
          filteredTitleResult.hasPii ||
          filteredTitleResult.hasSecrets ||
          filteredSummaryResult.hasPii ||
          filteredSummaryResult.hasSecrets ||
          filteredAnalysisResult.hasPii ||
          filteredAnalysisResult.hasSecrets
        ) {
          logger.warn(
            {
              tenantId,
              projectId,
              cardType,
              detectedTypes: Array.from(
                new Set([
                  ...filteredTitleResult.detectedTypes,
                  ...filteredSummaryResult.detectedTypes,
                  ...filteredAnalysisResult.detectedTypes,
                ]),
              ),
            },
            "[Guardrail Warning] PII or secrets detected in generated Intelligence Card. Content was redacted before storage and dispatch.",
          );
        }

        const expiresAt = calculateCardExpiration(severity, expiresInDays);

        const card = await prisma.intelligenceCard.create({
          data: {
            tenantId,
            projectId,
            cardType,
            title: sanitizedTitle,
            severity,
            summary: sanitizedSummary,
            // TYPE-CAST-REASON: Prisma Json field cast
            analysis: sanitizedAnalysis as unknown as Prisma.InputJsonValue,
            // TYPE-CAST-REASON: Prisma Json field cast
            recommendedActions:
              recommendedActions as unknown as Prisma.InputJsonValue,
            sourceEventId: sourceEventId || null,
            status: "pending_review",
            expiresAt,
          },
        });

        span.attributes.cardId = card.id;

        // Real-time Redis pub/sub dispatch to notification stream
        try {
          await redis.publish(
            `pillar-ai:cards:${tenantId}`,
            JSON.stringify({
              type: "NEW_INTELLIGENCE_CARD",
              cardId: card.id,
              tenantId,
              projectId,
              severity,
              title,
              expiresAt: card.expiresAt ? card.expiresAt.toISOString() : null,
            }),
          );
        } catch (err) {
          logger.warn(
            { err, tenantId, cardId: card.id },
            "[PillarAI] Redis publish failed for intelligence card notification",
          );
        }

        // Proactive enterprise notification dispatch (in-app and email)
        await dispatchIntelligenceCardNotification({
          tenantId,
          projectId,
          cardId: card.id,
          title,
          summary,
          severity,
          cardType,
          isApprovalRequired: false,
        });

        return {
          cardId: card.id,
          status: card.status,
          createdAt: card.createdAt.toISOString(),
          expiresAt: card.expiresAt ? card.expiresAt.toISOString() : undefined,
        };
      },
    );
  },
});
