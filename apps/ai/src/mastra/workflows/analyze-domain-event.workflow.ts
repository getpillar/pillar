import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";
import { prisma } from "@pillar/database";
import { assessEventSeverity } from "../../domain/event-classifier.rules.js";
import { sanitizePayload } from "../../domain/guardrails.js";
import { buildAnalysisPrompt } from "../../domain/prompt-templates.js";
import { constructionPMAgent } from "../agents/construction-pm.agent.js";
import { logger } from "@/common/logger.js";
import type { DomainEventType } from "@pillar/shared";

const EventPayloadSchema = z.object({
  eventId: z.string(),
  tenantId: z.string(),
  projectId: z.string().optional(),
  eventType: z.string(),
});

export const stepValidatePayload = createStep({
  id: "step-validate-payload",
  inputSchema: EventPayloadSchema,
  outputSchema: EventPayloadSchema,
  execute: async ({ inputData }) => {
    return EventPayloadSchema.parse(inputData);
  },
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
  }),
  execute: async ({ inputData }) => {
    const { eventId, tenantId, eventType } = inputData;
    const outboxRecord = await prisma.domainEventOutbox.findFirst({
      where: { eventId, tenantId },
    });

    if (outboxRecord) {
      await prisma.domainEventOutbox.update({
        where: { id: outboxRecord.id },
        data: { status: "processing" },
      });
    }

    const rawPayload = (outboxRecord?.payload as Record<string, unknown>) || {};
    const sanitized = sanitizePayload(rawPayload);

    return {
      eventId,
      tenantId,
      projectId:
        inputData.projectId || (sanitized.projectId as string) || undefined,
      eventType,
      payload: sanitized,
    };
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
    const { eventType, payload } = inputData;
    const severity = assessEventSeverity(eventType as DomainEventType, payload);
    const shouldAnalyze =
      severity === "critical" || severity === "high" || severity === "medium";

    return {
      shouldAnalyze,
      severity,
      ...inputData,
    };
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
    const startTime = Date.now();
    const { shouldAnalyze, eventId, tenantId, projectId, eventType, payload } =
      inputData;

    if (!shouldAnalyze) {
      logger.info(
        `[Workflow] Skipping LLM reasoning for low severity event ${eventId}`,
      );
      return {
        status: "skipped",
        durationMs: Date.now() - startTime,
        eventId,
        tenantId,
        projectId,
      };
    }

    const prompt = buildAnalysisPrompt(eventType, eventId, payload);
    let status = "success";
    let errorMsg: string | undefined;

    try {
      logger.info(
        `[Workflow] Invoking constructionPMAgent for event ${eventId}...`,
      );
      await constructionPMAgent.generate(prompt);
    } catch (e: unknown) {
      status = "failed";
      errorMsg = (e as Error).message || String(e);
      logger.error(
        `[Workflow] Agent reasoning failed for event ${eventId}: ${errorMsg}`,
      );
    }

    const durationMs = Date.now() - startTime;

    // Audit Log
    await prisma.pillarAIRunLog.create({
      data: {
        tenantId,
        projectId: projectId || null,
        triggerEventId: eventId,
        status,
        durationMs,
        modelUsed:
          (constructionPMAgent.model as string) || "google/gemini-2.5-flash",
        error: errorMsg || null,
      },
    });

    // Complete Outbox Record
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
  steps: [
    stepValidatePayload,
    stepHydrateEvent,
    stepAssessSeverity,
    stepInvokeAgent,
  ],
});

analyzeDomainEventWorkflow.commit();
