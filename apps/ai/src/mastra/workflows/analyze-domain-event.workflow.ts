import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";
import { prisma } from "@pillar/database";
import { assessEventSeverity } from "../../domain/event-classifier.rules.js";
import {
  sanitizePayload,
  validateOutput,
  filterOutputContent,
} from "../../domain/guardrails.js";
import { buildAnalysisPrompt } from "../../domain/prompt-templates.js";
import { computePromptHash } from "../../domain/prompt-hash.js";
import { constructionPMAgent } from "../agents/construction-pm.agent.js";
import { logger } from "../../common/logger.js";
import { traceAsync } from "../../common/tracer.js";
import {
  llmCircuitBreaker,
  isProviderOutageError,
} from "../../common/circuit-breaker.js";
import type { DomainEventType } from "@pillar/shared";

const EventPayloadSchema = z.object({
  eventId: z.string(),
  tenantId: z.string(),
  projectId: z.string().optional(),
  eventType: z.string(),
});

export const stepHydrateEvent = createStep({
  id: "step-hydrate-event",
  inputSchema: EventPayloadSchema,
  outputSchema: z.object({
    eventId: z.string(),
    tenantId: z.string(),
    projectId: z.string().optional(),
    eventType: z.string(),
    payload: z.record(z.unknown()),
    isAlreadyProcessed: z.boolean().default(false),
  }),
  execute: async ({ inputData }) => {
    return traceAsync(
      {
        name: "step-hydrate-event",
        attributes: {
          eventId: inputData.eventId,
          tenantId: inputData.tenantId,
          eventType: inputData.eventType,
        },
      },
      async () => {
        const { eventId, tenantId, eventType } = inputData;
        const outboxRecord = await prisma.domainEventOutbox.findUnique({
          where: { eventId },
        });

        // Idempotency guard (AI-1): Check if outbox event was already processed/delivered
        const isAlreadyProcessed = outboxRecord?.status === "delivered";

        if (outboxRecord && !isAlreadyProcessed) {
          await prisma.domainEventOutbox.update({
            where: { id: outboxRecord.id },
            data: { status: "processing" },
          });
        }

        const rawPayload =
          (outboxRecord?.payload as Record<string, unknown>) || {};
        const sanitized = sanitizePayload(rawPayload);

        return {
          eventId,
          tenantId,
          projectId:
            inputData.projectId || (sanitized.projectId as string) || undefined,
          eventType,
          payload: sanitized,
          isAlreadyProcessed,
        };
      },
    );
  },
});

export const stepAssessSeverity = createStep({
  id: "step-assess-severity",
  inputSchema: z.object({
    eventId: z.string(),
    tenantId: z.string(),
    projectId: z.string().optional(),
    eventType: z.string(),
    payload: z.record(z.unknown()),
    isAlreadyProcessed: z.boolean().optional(),
  }),
  outputSchema: z.object({
    shouldAnalyze: z.boolean(),
    severity: z.string(),
    eventId: z.string(),
    tenantId: z.string(),
    projectId: z.string().optional(),
    eventType: z.string(),
    payload: z.record(z.unknown()),
  }),
  execute: async ({ inputData }) => {
    return traceAsync(
      {
        name: "step-assess-severity",
        attributes: {
          eventId: inputData.eventId,
          tenantId: inputData.tenantId,
          eventType: inputData.eventType,
        },
      },
      async () => {
        const { eventType, payload, isAlreadyProcessed } = inputData;

        // Skip LLM reasoning if event was already delivered to prevent duplicate token costs (AI-1)
        if (isAlreadyProcessed) {
          logger.info(
            { eventId: inputData.eventId, tenantId: inputData.tenantId },
            "[Workflow] Event already delivered. Skipping duplicate LLM reasoning to prevent double AI cost (AI-1).",
          );
          return {
            shouldAnalyze: false,
            severity: "info",
            ...inputData,
          };
        }

        const severity = assessEventSeverity(
          eventType as DomainEventType,
          payload,
        );
        const shouldAnalyze =
          severity === "critical" ||
          severity === "high" ||
          severity === "medium";

        return {
          shouldAnalyze,
          severity,
          ...inputData,
        };
      },
    );
  },
});

export const stepInvokeAgent = createStep({
  id: "step-invoke-agent",
  inputSchema: z.object({
    shouldAnalyze: z.boolean(),
    severity: z.string(),
    eventId: z.string(),
    tenantId: z.string(),
    projectId: z.string().optional(),
    eventType: z.string(),
    payload: z.record(z.unknown()),
  }),
  outputSchema: z.object({
    status: z.string(),
    durationMs: z.number(),
    eventId: z.string(),
    tenantId: z.string(),
    projectId: z.string().optional(),
  }),
  execute: async ({ inputData }) => {
    return traceAsync(
      {
        name: "step-invoke-agent",
        attributes: {
          eventId: inputData.eventId,
          tenantId: inputData.tenantId,
          projectId: inputData.projectId || "none",
          eventType: inputData.eventType,
          severity: inputData.severity,
          shouldAnalyze: inputData.shouldAnalyze,
        },
      },
      async (span) => {
        const startTime = Date.now();
        const {
          shouldAnalyze,
          severity,
          eventId,
          tenantId,
          projectId,
          eventType,
          payload,
        } = inputData;

        if (!shouldAnalyze) {
          logger.info(
            { eventId, tenantId, severity },
            "[Workflow] Skipping LLM reasoning for low severity event",
          );
          return {
            status: "skipped",
            durationMs: Date.now() - startTime,
            eventId,
            tenantId,
            projectId,
          };
        }

        if (!llmCircuitBreaker.isAvailable()) {
          const stats = llmCircuitBreaker.getStats();
          logger.warn(
            { eventId, tenantId, stats },
            "[Workflow] Circuit breaker is OPEN. Fast-failing LLM invocation to prevent cascading failure.",
          );
          const durationMs = Date.now() - startTime;
          const outageErrorMsg =
            "LLM Circuit Breaker is OPEN: upstream AI provider outage detected";

          await prisma.pillarAIRunLog.create({
            data: {
              tenantId,
              projectId: projectId || null,
              triggerEventId: eventId,
              status: "circuit_breaker_open",
              durationMs,
              modelUsed:
                (constructionPMAgent.model as string) ||
                "google/gemini-2.5-flash",
              promptHash: null,
              inputTokens: null,
              outputTokens: null,
              estimatedCostUsd: null,
              resultCardId: null,
              error: outageErrorMsg,
            },
          });

          await prisma.domainEventOutbox.updateMany({
            where: { eventId, tenantId },
            data: {
              status: "failed",
              processedAt: new Date(),
              error: outageErrorMsg,
            },
          });

          return {
            status: "circuit_breaker_open",
            durationMs,
            eventId,
            tenantId,
            projectId,
          };
        }

        const prompt = buildAnalysisPrompt(
          eventType,
          eventId,
          payload,
          tenantId,
          projectId,
        );
        const promptHash = computePromptHash(prompt);
        span.attributes.promptHash = promptHash;

        let status = "success";
        let errorMsg: string | undefined;
        let inputTokens: number | null = null;
        let outputTokens: number | null = null;
        let estimatedCostUsd: number | null = null;

        try {
          logger.info(
            { eventId, tenantId, projectId },
            "[Workflow] Invoking constructionPMAgent for event...",
          );

          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 60_000);

          try {
            const response = await constructionPMAgent.generate(prompt, {
              abortSignal: controller.signal,
            });

            const rawText = response?.text || "";
            validateOutput(
              rawText,
              z.string().min(1, "LLM agent output text cannot be empty"),
            );

            const filterResult = filterOutputContent(rawText);
            if (filterResult.hasPii || filterResult.hasSecrets) {
              logger.warn(
                {
                  eventId,
                  tenantId,
                  projectId,
                  detectedTypes: filterResult.detectedTypes,
                  matchCount: filterResult.matchCount,
                },
                "[Guardrail Warning] PII or secrets detected and sanitized in agent reasoning text",
              );
            }

            llmCircuitBreaker.recordSuccess();

            if (response && response.usage) {
              inputTokens =
                (
                  response.usage as {
                    promptTokens?: number;
                    inputTokens?: number;
                  }
                ).promptTokens ??
                (response.usage as { inputTokens?: number }).inputTokens ??
                null;
              outputTokens =
                (
                  response.usage as {
                    completionTokens?: number;
                    outputTokens?: number;
                  }
                ).completionTokens ??
                (response.usage as { outputTokens?: number }).outputTokens ??
                null;

              if (inputTokens !== null && outputTokens !== null) {
                estimatedCostUsd = Number(
                  (inputTokens * 0.00000015 + outputTokens * 0.0000006).toFixed(
                    6,
                  ),
                );
              }
            }
          } finally {
            clearTimeout(timeoutId);
          }
        } catch (e: unknown) {
          errorMsg = (e as Error).message || String(e);
          status = errorMsg.includes("Guardrail")
            ? "guardrail_rejected"
            : "failed";
          if (isProviderOutageError(e)) {
            llmCircuitBreaker.recordFailure(e);
          }
          logger.error(
            { eventId, tenantId, errorMsg, status, err: e },
            "[Workflow] Agent reasoning or guardrail validation failed for event",
          );
        }

        const durationMs = Date.now() - startTime;

        const producedCard = await prisma.intelligenceCard.findFirst({
          where: { sourceEventId: eventId, tenantId },
          orderBy: { createdAt: "desc" },
          select: { id: true },
        });

        await prisma.pillarAIRunLog.create({
          data: {
            tenantId,
            projectId: projectId || null,
            triggerEventId: eventId,
            status,
            durationMs,
            modelUsed:
              (constructionPMAgent.model as string) ||
              "google/gemini-2.5-flash",
            promptHash,
            inputTokens,
            outputTokens,
            estimatedCostUsd,
            resultCardId: producedCard?.id || null,
            error: errorMsg || null,
          },
        });

        await prisma.domainEventOutbox.updateMany({
          where: { eventId, tenantId },
          data: {
            status: status === "success" ? "delivered" : "failed",
            processedAt: new Date(),
            error: errorMsg || null,
          },
        });

        return {
          status,
          durationMs,
          eventId,
          tenantId,
          projectId,
        };
      },
    );
  },
});

export const analyzeDomainEventWorkflow = createWorkflow({
  id: "analyze-domain-event-workflow",
  inputSchema: EventPayloadSchema,
  outputSchema: z.object({
    status: z.string(),
    durationMs: z.number(),
    eventId: z.string(),
    tenantId: z.string(),
    projectId: z.string().optional(),
  }),
  steps: [stepHydrateEvent, stepAssessSeverity, stepInvokeAgent],
});

analyzeDomainEventWorkflow.commit();
