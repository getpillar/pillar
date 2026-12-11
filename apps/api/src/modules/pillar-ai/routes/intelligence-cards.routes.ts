import { FastifyPluginAsync, FastifyRequest, FastifyReply } from "fastify";
import { prisma, Prisma } from "@pillar/database";
import { pillarAIQueue } from "@/common/queues.js";
import { randomUUID, randomBytes } from "node:crypto";
import { redis, createRedisConnection } from "@/common/redis.js";
import {
  pillarAIConfig,
  serverConfig,
  injectTraceHeaders,
} from "@pillar/config";
import type {
  AIChatResponse,
  EmbedDocumentResponse,
  AICostAggregationResponse,
  ModelCostBreakdown,
  DailyCostBreakdown,
  ProjectAIHealthAssessment,
} from "@pillar/shared";
import { Role } from "@pillar/shared";
import { cacheService } from "@/plugins/cache.plugin.js";
import { requireEntitlement } from "@/plugins/entitlement.plugin.js";
import {
  resolveRestrictedProjectIds,
  resolveScopedProjectFilter,
} from "@/plugins/rbac.plugin.js";
import {
  cardIdParamSchema,
  conversationIdParamSchema,
  cardActionParamsSchema,
  healthAssessmentParamsSchema,
  aiCostsQuerySchema,
  listConversationsQuerySchema,
  listIntelligenceCardsQuerySchema,
  aiRunsQuerySchema,
  healthAssessmentQuerySchema,
  streamTicketQuerySchema,
  embedDocumentBodySchema,
  aiChatBodySchema,
  createConversationBodySchema,
  reviewCardBodySchema,
  triggerAnalysisBodySchema,
  healthAssessmentBodySchema,
  type AICostsQuery,
  type ListConversationsQuery,
  type ListIntelligenceCardsQuery,
  type AIRunsQuery,
  type HealthAssessmentQuery,
  type StreamTicketQuery,
  type EmbedDocumentBody,
  type AIChatBody,
  type CreateConversationBody,
  type ReviewCardBody,
  type TriggerAnalysisBody,
  type HealthAssessmentBody,
  type CardIdParam,
  type ConversationIdParam,
  type CardActionParams,
  type HealthAssessmentParams,
} from "../schemas/intelligence-cards.schema.js";

const aiTags = ["PillarAI"];

function getUserId(requestUser: unknown): string | undefined {
  if (
    typeof requestUser === "object" &&
    requestUser !== null &&
    "id" in requestUser
  ) {
    return (requestUser as { id: string }).id;
  }
  if (typeof requestUser === "string") {
    return requestUser;
  }
  return undefined;
}

/**
 * Resolves the target PillarAI service endpoint URL from centralized config,
 * supporting separate container/orchestrator hostnames (e.g. http://pillar-ai:4100).
 */
export function buildPillarAIUrl(path: string): string {
  const baseUrl = (
    pillarAIConfig.url || `http://127.0.0.1:${pillarAIConfig.port || 4100}`
  ).replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${baseUrl}${normalizedPath}`;
}

export const intelligenceCardRoutes: FastifyPluginAsync = async (fastify) => {
  const resolveScopedProject = async (
    request: FastifyRequest,
    requestedProjectId?: string,
  ): Promise<string | { in: string[] } | undefined> => {
    const isRestricted =
      Boolean(request.userRole) &&
      request.userRole !== Role.Owner &&
      request.userRole !== Role.Admin;
    if (!isRestricted || !request.tenantId) {
      return requestedProjectId;
    }
    const allowedProjectIds = await resolveRestrictedProjectIds(
      request.tenantId,
      {
        userId: getUserId(request.user) ?? request.userId,
        userRole: request.userRole,
      },
    );
    return resolveScopedProjectFilter(requestedProjectId, allowedProjectIds);
  };

  // Gate all PillarAI features behind the "pillar_ai" entitlement (excluding public /health check)
  fastify.addHook("preHandler", async (request, reply) => {
    if (request.url.endsWith("/health") || request.url.includes("/health?")) {
      return;
    }
    return requireEntitlement("pillar_ai")(request, reply);
  });

  // GET /pillar-ai/health — Resilient PillarAI microservice and circuit breaker health check
  fastify.get(
    "/health",
    {
      schema: {
        tags: aiTags,
        summary: "PillarAI microservice and circuit breaker health check",
      },
    },
    async (_request, reply) => {
      const aiUrl = buildPillarAIUrl("/health");

      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3_000);

        const response = await fetch(aiUrl, {
          method: "GET",
          headers: injectTraceHeaders(),
          signal: controller.signal,
        }).finally(() => clearTimeout(timeoutId));

        if (response.ok) {
          const data = (await response.json()) as Record<string, unknown>;
          const circuitBreaker =
            (data.circuitBreaker as Record<string, unknown>) || {};
          const isBreakerOpen = circuitBreaker.state === "OPEN";

          return reply.send({
            status: isBreakerOpen ? "degraded" : "healthy",
            available: !isBreakerOpen,
            circuitBreaker,
            service: data.service || "pillar-ai",
            enabled: data.enabled ?? true,
            timestamp: new Date().toISOString(),
          });
        }

        const errorText = await response.text().catch(() => "");
        return reply.send({
          status: "degraded",
          available: false,
          error: `AI microservice returned status ${response.status}`,
          details: errorText,
          circuitBreaker: { state: "OPEN" },
          timestamp: new Date().toISOString(),
        });
      } catch (err: unknown) {
        return reply.send({
          status: "unavailable",
          available: false,
          error:
            err instanceof Error ? err.message : "AI microservice unreachable",
          circuitBreaker: { state: "OPEN" },
          timestamp: new Date().toISOString(),
        });
      }
    },
  );

  // GET /pillar-ai/costs — AI cost, token usage, and model performance aggregation
  fastify.get<{
    Querystring: AICostsQuery;
  }>(
    "/costs",
    {
      schema: {
        tags: aiTags,
        summary: "AI cost, token usage, and model performance aggregation",
        querystring: aiCostsQuerySchema,
      },
    },
    async (request) => {
      const tenantId = request.tenantId;
      const { projectId, startDate, endDate } = request.query;
      const projectFilter = await resolveScopedProject(request, projectId);

      const where: Record<string, unknown> = {};
      if (tenantId) where.tenantId = tenantId;
      if (projectFilter !== undefined) where.projectId = projectFilter;

      if (startDate || endDate) {
        const createdAtFilter: Record<string, Date> = {};
        if (startDate) createdAtFilter.gte = new Date(startDate);
        if (endDate) createdAtFilter.lte = new Date(endDate);
        where.createdAt = createdAtFilter;
      }

      const runs = await prisma.pillarAIRunLog.findMany({
        where,
        select: {
          id: true,
          status: true,
          durationMs: true,
          modelUsed: true,
          inputTokens: true,
          outputTokens: true,
          estimatedCostUsd: true,
          createdAt: true,
        },
        orderBy: { createdAt: "asc" },
      });

      let totalCostUsd = 0;
      let totalInputTokens = 0;
      let totalOutputTokens = 0;
      let totalDurationMs = 0;
      let successfulRuns = 0;

      const modelMap = new Map<string, ModelCostBreakdown>();
      const dailyMap = new Map<string, DailyCostBreakdown>();

      for (const run of runs) {
        const cost = Number(run.estimatedCostUsd || 0);
        const inputT = run.inputTokens || 0;
        const outputT = run.outputTokens || 0;
        const duration = run.durationMs || 0;
        const model = run.modelUsed || "unknown";
        const dateStr = run.createdAt.toISOString().split("T")[0] || "unknown";

        totalCostUsd += cost;
        totalInputTokens += inputT;
        totalOutputTokens += outputT;
        totalDurationMs += duration;
        if (run.status === "success") {
          successfulRuns += 1;
        }

        // Model breakdown accumulation
        const existingModel = modelMap.get(model) || {
          model,
          costUsd: 0,
          runs: 0,
          inputTokens: 0,
          outputTokens: 0,
        };
        existingModel.costUsd = Number(
          (existingModel.costUsd + cost).toFixed(6),
        );
        existingModel.runs += 1;
        existingModel.inputTokens += inputT;
        existingModel.outputTokens += outputT;
        modelMap.set(model, existingModel);

        // Daily cost accumulation
        const existingDaily = dailyMap.get(dateStr) || {
          date: dateStr,
          costUsd: 0,
          runs: 0,
          inputTokens: 0,
          outputTokens: 0,
        };
        existingDaily.costUsd = Number(
          (existingDaily.costUsd + cost).toFixed(6),
        );
        existingDaily.runs += 1;
        existingDaily.inputTokens += inputT;
        existingDaily.outputTokens += outputT;
        dailyMap.set(dateStr, existingDaily);
      }

      const totalRuns = runs.length;
      const successRate =
        totalRuns > 0
          ? Number(((successfulRuns / totalRuns) * 100).toFixed(1))
          : 100;
      const avgDurationMs =
        totalRuns > 0 ? Math.round(totalDurationMs / totalRuns) : 0;

      const response: AICostAggregationResponse = {
        totalCostUsd: Number(totalCostUsd.toFixed(6)),
        totalInputTokens,
        totalOutputTokens,
        totalRuns,
        successRate,
        avgDurationMs,
        breakdownByModel: Array.from(modelMap.values()).sort(
          (a, b) => b.costUsd - a.costUsd,
        ),
        dailyCosts: Array.from(dailyMap.values()).sort((a, b) =>
          a.date.localeCompare(b.date),
        ),
      };

      return response;
    },
  );

  // POST /pillar-ai/documents/embed — Ingest document content for RAG vector retrieval
  fastify.post<{
    Body: EmbedDocumentBody;
  }>(
    "/documents/embed",
    {
      schema: {
        tags: aiTags,
        summary: "Ingest document content for RAG vector retrieval",
        body: embedDocumentBodySchema,
      },
    },
    async (request, reply) => {
      const tenantId = request.tenantId;
      const { projectId, documentId, documentName, documentType, content } =
        request.body || {};

      if (!documentId || !documentName || !content) {
        return reply.badRequest(
          "documentId, documentName, and content are required",
        );
      }

      if (!tenantId) {
        return reply.badRequest("tenantId context is required");
      }

      if (projectId) {
        const project = await prisma.project.findFirst({
          where: { id: projectId, tenantId },
        });
        if (!project) {
          return reply.notFound("Project not found or access denied");
        }
      }

      const aiUrl = buildPillarAIUrl("/documents/embed");

      try {
        const response = await fetch(aiUrl, {
          method: "POST",
          headers: injectTraceHeaders({
            "Content-Type": "application/json",
            "x-api-key": pillarAIConfig.serviceKey,
            "x-tenant-id": tenantId,
          }),
          body: JSON.stringify({
            tenantId,
            projectId,
            documentId,
            documentName,
            documentType,
            content,
          }),
        });

        if (!response.ok) {
          const errorText = await response.text();
          return reply.status(response.status).send({
            error: "PillarAI microservice returned an error",
            details: errorText,
          });
        }

        const data = (await response.json()) as EmbedDocumentResponse;
        return data;
      } catch (err: unknown) {
        request.log.error(
          { err, documentId, tenantId },
          "Failed to reach PillarAI microservice for document embedding",
        );
        return reply.internalServerError(
          "Failed to communicate with PillarAI engine",
        );
      }
    },
  );

  // POST /pillar-ai/chat — Conversational AI with project-scoped context & persistence
  fastify.post<{
    Body: AIChatBody;
  }>(
    "/chat",
    {
      schema: {
        tags: aiTags,
        summary: "Conversational AI with project-scoped context & persistence",
        body: aiChatBodySchema,
      },
    },
    async (request, reply) => {
      const tenantId = request.tenantId;
      const userId = getUserId(request.user);
      const { projectId, message, conversationId, title, history, stream } =
        request.body || {};

      if (!projectId || !message) {
        return reply.badRequest("projectId and message are required");
      }

      if (!tenantId) {
        return reply.badRequest("tenantId context is required");
      }

      // Verify project exists and belongs to this tenant
      const project = await prisma.project.findFirst({
        where: { id: projectId, tenantId },
      });

      if (!project) {
        return reply.notFound("Project not found or access denied");
      }

      // Resolve existing conversation or create new one
      let conversation;
      if (conversationId) {
        conversation = await prisma.aIConversation.findFirst({
          where: { id: conversationId, tenantId },
        });
        if (!conversation) {
          return reply.notFound("Conversation not found or access denied");
        }
      } else {
        const convTitle =
          title ||
          (message.length > 50 ? `${message.slice(0, 47)}...` : message);
        conversation = await prisma.aIConversation.create({
          data: {
            tenantId,
            projectId,
            userId: userId || "anonymous",
            title: convTitle,
          },
        });
      }

      // Persist user message
      await prisma.aIMessage.create({
        data: {
          conversationId: conversation.id,
          tenantId,
          role: "user",
          content: message,
        },
      });

      // If client did not provide history, load recent messages from DB
      let effectiveHistory = history;
      if (!effectiveHistory || effectiveHistory.length === 0) {
        const previousMessages = await prisma.aIMessage.findMany({
          where: { conversationId: conversation.id, tenantId },
          orderBy: { createdAt: "asc" },
          take: 20,
        });

        // Filter out the message we just created so we don't duplicate it in the prompt
        effectiveHistory = previousMessages.slice(0, -1).map((m) => ({
          role: m.role as "user" | "assistant" | "system",
          content: m.content,
        }));
      }

      const aiUrl = buildPillarAIUrl("/chat");

      const startTime = Date.now();
      const isStreaming =
        Boolean(stream) ||
        (request.headers.accept?.includes("text/event-stream") ?? false);

      if (isStreaming) {
        reply.raw.setHeader("Content-Type", "text/event-stream");
        reply.raw.setHeader("Cache-Control", "no-cache, no-transform");
        reply.raw.setHeader("Connection", "keep-alive");
        reply.raw.setHeader(
          "Access-Control-Allow-Origin",
          serverConfig.corsOrigin[0] ?? "*",
        );
        reply.raw.flushHeaders();

        // Send initial start event with conversation ID
        reply.raw.write(
          `data: ${JSON.stringify({ type: "start", conversationId: conversation.id })}\n\n`,
        );

        const controller = new AbortController();
        request.raw.on("close", () => {
          if (!controller.signal.aborted) {
            controller.abort();
          }
        });

        try {
          const response = await fetch(aiUrl, {
            method: "POST",
            headers: injectTraceHeaders({
              "Content-Type": "application/json",
              Accept: "text/event-stream",
              "x-api-key": pillarAIConfig.serviceKey,
              "x-tenant-id": tenantId,
            }),
            body: JSON.stringify({
              tenantId,
              userId,
              projectId,
              message,
              history: effectiveHistory,
              stream: true,
            }),
            signal: controller.signal,
          });

          if (!response.ok) {
            const errorText = await response.text();
            reply.raw.write(
              `data: ${JSON.stringify({
                type: "error",
                error: `PillarAI microservice returned an error (${response.status}): ${errorText}`,
              })}\n\n`,
            );
            reply.raw.end();
            return;
          }

          let accumulatedText = "";
          let donePayload: {
            type: "done";
            response?: string;
            usage?: {
              inputTokens?: number;
              outputTokens?: number;
              estimatedCostUsd?: number;
            };
            runId?: string;
            durationMs?: number;
            timestamp?: string;
          } | null = null;
          let buffer = "";

          if (response.body) {
            if (
              typeof (response.body as unknown as { getReader: unknown })
                .getReader === "function"
            ) {
              const reader = (
                response.body as unknown as {
                  getReader: () => ReadableStreamDefaultReader<Uint8Array>;
                }
              ).getReader();
              const decoder = new TextDecoder();
              let isDone = false;
              try {
                while (!isDone) {
                  const { done, value } = await reader.read();
                  if (done) {
                    isDone = true;
                    break;
                  }
                  buffer += decoder.decode(value, { stream: true });
                  const parts = buffer.split("\n\n");
                  buffer = parts.pop() ?? "";

                  for (const part of parts) {
                    const trimmed = part.trim();
                    if (!trimmed) continue;
                    if (trimmed === "data: [DONE]") continue;
                    if (trimmed.startsWith("data: ")) {
                      try {
                        const parsed = JSON.parse(trimmed.slice(6));
                        if (parsed.type === "token" && parsed.token) {
                          accumulatedText += parsed.token;
                          reply.raw.write(
                            `data: ${JSON.stringify(parsed)}\n\n`,
                          );
                        } else if (parsed.type === "done") {
                          donePayload = parsed;
                        } else if (parsed.type === "error") {
                          reply.raw.write(
                            `data: ${JSON.stringify(parsed)}\n\n`,
                          );
                        }
                      } catch {
                        // skip non-json
                      }
                    }
                  }
                }
              } finally {
                reader.releaseLock();
              }
            } else if (Symbol.asyncIterator in (response.body as object)) {
              const decoder = new TextDecoder();
              for await (const chunk of response.body as AsyncIterable<
                Uint8Array | string
              >) {
                buffer +=
                  typeof chunk === "string"
                    ? chunk
                    : decoder.decode(chunk, { stream: true });
                const parts = buffer.split("\n\n");
                buffer = parts.pop() ?? "";

                for (const part of parts) {
                  const trimmed = part.trim();
                  if (!trimmed) continue;
                  if (trimmed === "data: [DONE]") continue;
                  if (trimmed.startsWith("data: ")) {
                    try {
                      const parsed = JSON.parse(trimmed.slice(6));
                      if (parsed.type === "token" && parsed.token) {
                        accumulatedText += parsed.token;
                        reply.raw.write(`data: ${JSON.stringify(parsed)}\n\n`);
                      } else if (parsed.type === "done") {
                        donePayload = parsed;
                      } else if (parsed.type === "error") {
                        reply.raw.write(`data: ${JSON.stringify(parsed)}\n\n`);
                      }
                    } catch {
                      // skip non-json
                    }
                  }
                }
              }
            }
          }

          const durationMs = Date.now() - startTime;
          const finalResponseText =
            donePayload?.response || accumulatedText || "";

          // Persist assistant message
          const assistantMessage = await prisma.aIMessage.create({
            data: {
              conversationId: conversation.id,
              tenantId,
              role: "assistant",
              content: finalResponseText,
              inputTokens: donePayload?.usage?.inputTokens ?? null,
              outputTokens: donePayload?.usage?.outputTokens ?? null,
              estimatedCostUsd: donePayload?.usage?.estimatedCostUsd ?? null,
              durationMs: donePayload?.durationMs ?? durationMs,
              runId: donePayload?.runId ?? null,
            },
          });

          // Update conversation updatedAt timestamp
          await prisma.aIConversation.update({
            where: { id: conversation.id },
            data: { updatedAt: new Date() },
          });

          // Send enriched final done event
          reply.raw.write(
            `data: ${JSON.stringify({
              type: "done",
              response: finalResponseText,
              conversationId: conversation.id,
              messageId: assistantMessage.id,
              usage: donePayload?.usage,
              runId: donePayload?.runId,
              durationMs: donePayload?.durationMs ?? durationMs,
              timestamp: new Date().toISOString(),
            })}\n\n`,
          );

          reply.raw.write("data: [DONE]\n\n");
          reply.raw.end();
          return;
        } catch (err: unknown) {
          request.log.error(
            { err, projectId, tenantId },
            "Failed during PillarAI streaming chat",
          );
          const errMsg =
            err instanceof Error
              ? err.message
              : "Failed to communicate with PillarAI engine";
          reply.raw.write(
            `data: ${JSON.stringify({ type: "error", error: errMsg })}\n\n`,
          );
          reply.raw.end();
          return;
        }
      }

      // Standard Non-streaming request flow
      try {
        const response = await fetch(aiUrl, {
          method: "POST",
          headers: injectTraceHeaders({
            "Content-Type": "application/json",
            "x-api-key": pillarAIConfig.serviceKey,
            "x-tenant-id": tenantId,
          }),
          body: JSON.stringify({
            tenantId,
            userId,
            projectId,
            message,
            history: effectiveHistory,
          }),
        });

        const durationMs = Date.now() - startTime;

        if (!response.ok) {
          const errorText = await response.text();
          return reply.status(response.status).send({
            error: "PillarAI microservice returned an error",
            details: errorText,
          });
        }

        const data = (await response.json()) as AIChatResponse;

        // Persist assistant message
        const assistantMessage = await prisma.aIMessage.create({
          data: {
            conversationId: conversation.id,
            tenantId,
            role: "assistant",
            content: data.response,
            inputTokens: data.usage?.inputTokens ?? null,
            outputTokens: data.usage?.outputTokens ?? null,
            estimatedCostUsd: data.usage?.estimatedCostUsd ?? null,
            durationMs: data.durationMs ?? durationMs,
            runId: data.runId ?? null,
          },
        });

        // Update conversation updatedAt timestamp
        await prisma.aIConversation.update({
          where: { id: conversation.id },
          data: { updatedAt: new Date() },
        });

        return {
          ...data,
          conversationId: conversation.id,
          messageId: assistantMessage.id,
          durationMs: data.durationMs ?? durationMs,
        };
      } catch (err: unknown) {
        request.log.error(
          { err, projectId, tenantId },
          "Failed to reach PillarAI microservice for chat",
        );
        return reply.internalServerError(
          "Failed to communicate with PillarAI engine",
        );
      }
    },
  );

  // GET /pillar-ai/conversations — List chat conversations
  fastify.get<{
    Querystring: ListConversationsQuery;
  }>(
    "/conversations",
    {
      schema: {
        tags: aiTags,
        summary: "List chat conversations",
        querystring: listConversationsQuerySchema,
      },
    },
    async (request, reply) => {
      const tenantId = request.tenantId;
      const userId = getUserId(request.user);
      const { projectId, limit = 20, page = 1 } = request.query;

      if (!tenantId) {
        return reply.badRequest("tenantId context is required");
      }

      const take = Math.min(Math.max(Number(limit), 1), 50);
      const skip = (Math.max(Number(page), 1) - 1) * take;

      const projectFilter = await resolveScopedProject(request, projectId);
      const where: Record<string, unknown> = {
        tenantId,
        ...(projectFilter !== undefined ? { projectId: projectFilter } : {}),
        ...(userId ? { userId } : {}),
      };

      const [conversations, total] = await Promise.all([
        prisma.aIConversation.findMany({
          where,
          orderBy: { updatedAt: "desc" },
          take,
          skip,
          include: {
            _count: {
              select: { messages: true },
            },
            messages: {
              orderBy: { createdAt: "desc" },
              take: 1,
            },
          },
        }),
        prisma.aIConversation.count({ where }),
      ]);

      return {
        conversations,
        pagination: {
          page: Number(page),
          limit: take,
          total,
          totalPages: Math.ceil(total / take),
        },
      };
    },
  );

  // GET /pillar-ai/conversations/:conversationId — Get conversation with messages
  fastify.get<{
    Params: ConversationIdParam;
  }>(
    "/conversations/:conversationId",
    {
      schema: {
        tags: aiTags,
        summary: "Get conversation with messages",
        params: conversationIdParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = request.tenantId;
      const { conversationId } = request.params;

      if (!tenantId) {
        return reply.badRequest("tenantId context is required");
      }

      const conversation = await prisma.aIConversation.findFirst({
        where: { id: conversationId, tenantId },
        include: {
          messages: {
            orderBy: { createdAt: "asc" },
          },
        },
      });

      if (!conversation) {
        return reply.notFound("Conversation not found or access denied");
      }

      return conversation;
    },
  );

  // POST /pillar-ai/conversations — Create a new conversation thread
  fastify.post<{
    Body: CreateConversationBody;
  }>(
    "/conversations",
    {
      schema: {
        tags: aiTags,
        summary: "Create a new conversation thread",
        body: createConversationBodySchema,
      },
    },
    async (request, reply) => {
      const tenantId = request.tenantId;
      const userId = getUserId(request.user);
      const { projectId, title } = request.body || {};

      if (!tenantId) {
        return reply.badRequest("tenantId context is required");
      }

      if (projectId) {
        const project = await prisma.project.findFirst({
          where: { id: projectId, tenantId },
        });
        if (!project) {
          return reply.notFound("Project not found or access denied");
        }
      }

      const conversation = await prisma.aIConversation.create({
        data: {
          tenantId,
          projectId: projectId || null,
          userId: userId || "anonymous",
          title: title || "New Conversation",
        },
      });

      return reply.status(201).send(conversation);
    },
  );

  // DELETE /pillar-ai/conversations/:conversationId — Delete conversation thread
  fastify.delete<{
    Params: ConversationIdParam;
  }>(
    "/conversations/:conversationId",
    {
      schema: {
        tags: aiTags,
        summary: "Delete conversation thread",
        params: conversationIdParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = request.tenantId;
      const { conversationId } = request.params;

      if (!tenantId) {
        return reply.badRequest("tenantId context is required");
      }

      const conversation = await prisma.aIConversation.findFirst({
        where: { id: conversationId, tenantId },
      });

      if (!conversation) {
        return reply.notFound("Conversation not found or access denied");
      }

      await prisma.aIMessage.deleteMany({
        where: { conversationId, tenantId },
      });

      await prisma.aIConversation.delete({
        where: { id: conversationId },
      });

      return { success: true, conversationId };
    },
  );

  // GET /pillar-ai/cards — List intelligence cards
  fastify.get<{
    Querystring: ListIntelligenceCardsQuery;
  }>(
    "/cards",
    {
      schema: {
        tags: aiTags,
        summary: "List intelligence cards",
        querystring: listIntelligenceCardsQuerySchema,
      },
    },
    async (request) => {
      const tenantId = request.tenantId;
      const {
        projectId,
        status,
        severity,
        page = 1,
        limit = 20,
      } = request.query;

      const pageNum = Math.max(
        1,
        typeof page === "number" ? page : parseInt(page, 10),
      );
      const limitNum = Math.min(
        100,
        Math.max(1, typeof limit === "number" ? limit : parseInt(limit, 10)),
      );
      const skip = (pageNum - 1) * limitNum;
      const projectFilter = await resolveScopedProject(request, projectId);

      const where: Record<string, unknown> = {};
      if (tenantId) where.tenantId = tenantId;
      if (projectFilter !== undefined) where.projectId = projectFilter;
      if (status) where.status = status;
      if (severity) where.severity = severity;

      const [cards, total] = await Promise.all([
        prisma.intelligenceCard.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip,
          take: limitNum,
          include: {
            project: { select: { id: true, name: true } },
            reviewedBy: { select: { id: true, name: true, email: true } },
          },
        }),
        prisma.intelligenceCard.count({ where }),
      ]);

      return {
        cards,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.ceil(total / limitNum),
        },
      };
    },
  );

  // GET /pillar-ai/cards/:cardId — Get single card details
  fastify.get<{ Params: CardIdParam }>(
    "/cards/:cardId",
    {
      schema: {
        tags: aiTags,
        summary: "Get single card details",
        params: cardIdParamSchema,
      },
    },
    async (request, reply) => {
      const tenantId = request.tenantId;
      const { cardId } = request.params;

      const where: Record<string, unknown> = { id: cardId };
      if (tenantId) where.tenantId = tenantId;

      const card = await prisma.intelligenceCard.findFirst({
        where,
        include: {
          project: { select: { id: true, name: true } },
          reviewedBy: { select: { id: true, name: true, email: true } },
        },
      });

      if (!card) {
        return reply.notFound("Intelligence card not found");
      }

      return card;
    },
  );

  // PATCH /pillar-ai/cards/:cardId/review — Approve or reject card
  fastify.patch<{
    Params: CardIdParam;
    Body: ReviewCardBody;
  }>(
    "/cards/:cardId/review",
    {
      schema: {
        tags: aiTags,
        summary: "Approve or reject card",
        params: cardIdParamSchema,
        body: reviewCardBodySchema,
      },
    },
    async (request, reply) => {
      const tenantId = request.tenantId;
      const userId = getUserId(request.user);
      const { cardId } = request.params;
      const { status } = request.body;

      if (!["approved", "rejected"].includes(status)) {
        return reply.badRequest("Status must be approved or rejected");
      }

      const where: Record<string, unknown> = { id: cardId };
      if (tenantId) where.tenantId = tenantId;

      const card = await prisma.intelligenceCard.findFirst({
        where,
      });

      if (!card) {
        return reply.notFound("Intelligence card not found");
      }

      const updated = await prisma.intelligenceCard.update({
        where: { id: cardId },
        data: {
          status,
          reviewedById: userId || null,
          reviewedAt: new Date(),
        },
      });

      return updated;
    },
  );

  // POST /pillar-ai/cards/:cardId/actions/:actionId/execute — HITL Action Execution
  fastify.post<{
    Params: CardActionParams;
  }>(
    "/cards/:cardId/actions/:actionId/execute",
    {
      schema: {
        tags: aiTags,
        summary: "HITL Action Execution",
        params: cardActionParamsSchema,
      },
    },
    async (request, reply) => {
      const tenantId = request.tenantId;
      const userId = getUserId(request.user);
      const { cardId, actionId } = request.params;

      const where: Record<string, unknown> = { id: cardId };
      if (tenantId) where.tenantId = tenantId;

      const card = await prisma.intelligenceCard.findFirst({
        where,
      });

      if (!card) {
        return reply.notFound("Intelligence card not found");
      }

      const actions =
        (card.recommendedActions as Array<Record<string, unknown>>) || [];
      const action = actions.find((a) => a.actionId === actionId);

      if (!action) {
        return reply.notFound("Recommended action not found on this card");
      }

      // Execute recommended action atomically in Prisma transaction
      await prisma.$transaction(async (tx) => {
        // 1. Log financial ledger / audit record if action involves budget or PO
        if (
          action.type === "REALLOCATE_BUDGET" ||
          action.type === "EXPEDITE_PO"
        ) {
          await tx.financialLedgerRecord.create({
            data: {
              tenantId: tenantId || card.tenantId,
              projectId: card.projectId,
              entryType: "DEBIT",
              sourceCategory: "AI_HITL_ACTION",
              sourceId: actionId,
              amount: new Prisma.Decimal(Number(action.estimatedCost || 0)),
              description: `Executed AI Action: ${action.label} (Card: ${card.title})`,
              recordedBy: userId || null,
            },
          });
        }

        // 2. Mark card status as approved and executed
        await tx.intelligenceCard.update({
          where: { id: cardId },
          data: {
            status: "approved",
            reviewedById: userId || null,
            reviewedAt: new Date(),
          },
        });
      });

      return {
        success: true,
        message: `Action ${actionId} (${action.label}) executed successfully via HITL approval.`,
        executedAt: new Date().toISOString(),
      };
    },
  );

  // POST /pillar-ai/analyze — Manually trigger analysis for project
  fastify.post<{
    Body: TriggerAnalysisBody;
  }>(
    "/analyze",
    {
      schema: {
        tags: aiTags,
        summary: "Manually trigger analysis for project",
        body: triggerAnalysisBodySchema,
      },
    },
    async (request, reply) => {
      const tenantId = request.tenantId;
      const userId = getUserId(request.user);
      const { projectId, eventType = "TASK_DELAYED" } = request.body || {};

      if (!projectId) {
        return reply.badRequest("projectId is required");
      }

      if (!tenantId) {
        return reply.badRequest("tenantId is required");
      }

      const project = await prisma.project.findFirst({
        where: { id: projectId, tenantId },
      });

      if (!project) {
        return reply.notFound("Project not found");
      }

      const eventId = `manual_${randomUUID()}`;

      // Write Outbox
      await prisma.domainEventOutbox.create({
        data: {
          eventId,
          eventType,
          tenantId,
          projectId,
          payload: {
            projectId,
            triggeredManually: true,
            triggeredBy: userId || "anonymous",
          },
          status: "pending",
        },
      });

      // Enqueue BullMQ Job
      const job = await pillarAIQueue.add(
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
      );

      return {
        success: true,
        message: "Analysis job queued successfully",
        jobId: job.id,
        eventId,
      };
    },
  );

  // GET /pillar-ai/runs — Admin endpoint for AI run logs
  fastify.get<{
    Querystring: AIRunsQuery;
  }>(
    "/runs",
    {
      schema: {
        tags: aiTags,
        summary: "Admin endpoint for AI run logs",
        querystring: aiRunsQuerySchema,
      },
    },
    async (request) => {
      const tenantId = request.tenantId;
      const { projectId, status, limit = 20 } = request.query;

      const limitNum = Math.min(
        100,
        Math.max(1, typeof limit === "number" ? limit : parseInt(limit, 10)),
      );
      const projectFilter = await resolveScopedProject(request, projectId);
      const where: Record<string, unknown> = {};
      if (tenantId) where.tenantId = tenantId;
      if (projectFilter !== undefined) where.projectId = projectFilter;
      if (status) where.status = status;

      const runs = await prisma.pillarAIRunLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limitNum,
      });

      return { runs };
    },
  );

  // Health assessment handler for GET & POST
  type HealthAssessmentRequest = FastifyRequest<{
    Params: HealthAssessmentParams;
    Querystring: HealthAssessmentQuery;
    Body: HealthAssessmentBody;
  }>;

  const handleHealthAssessment = async (
    request: HealthAssessmentRequest,
    reply: FastifyReply,
  ) => {
    const tenantId = request.tenantId;
    const { projectId } = request.params;
    const forceFresh =
      request.body?.forceFresh ?? request.query?.forceFresh === "true";

    if (!tenantId) {
      return reply.badRequest("Tenant context is required");
    }

    const project = await prisma.project.findFirst({
      where: { id: projectId, tenantId },
      select: { id: true, name: true },
    });

    if (!project) {
      return reply.notFound("Project not found or access denied");
    }

    const cacheKey = `tenant:${tenantId}:project:${projectId}:ai-health`;
    if (!forceFresh) {
      const cached = await cacheService.get(cacheKey);
      if (cached) {
        return reply.send({ success: true, data: cached });
      }
    }

    const aiUrl = buildPillarAIUrl(`/projects/${projectId}/health-assessment`);

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10_000);

      const response = await fetch(aiUrl, {
        method: "POST",
        headers: injectTraceHeaders({
          "Content-Type": "application/json",
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
        }),
        body: JSON.stringify({
          tenantId,
          projectId,
          forceFreshAi: forceFresh,
        }),
        signal: controller.signal,
      }).finally(() => clearTimeout(timeoutId));

      if (response.ok) {
        const assessment = (await response.json()) as ProjectAIHealthAssessment;
        await cacheService.set(cacheKey, assessment, 120); // 2 min cache
        return reply.send({ success: true, data: assessment });
      }

      const errorText = await response.text().catch(() => "");
      request.log.error(
        { status: response.status, errorText, projectId },
        "PillarAI health assessment evaluation returned an error",
      );
      return reply.status(response.status).send({
        error: "Failed to evaluate project AI health",
        details: errorText,
      });
    } catch (err: unknown) {
      request.log.error(
        { err, projectId },
        "PillarAI microservice unreachable for health assessment",
      );
      return reply.status(503).send({
        error: "AI Health Assessment Service Unavailable",
        details: err instanceof Error ? err.message : "Service unreachable",
      });
    }
  };

  // GET /pillar-ai/projects/:projectId/health-assessment — Project AI Health Score & Assessment
  fastify.get<{
    Params: HealthAssessmentParams;
    Querystring: HealthAssessmentQuery;
  }>(
    "/projects/:projectId/health-assessment",
    {
      schema: {
        tags: aiTags,
        summary: "Project AI Health Score & Assessment",
        params: healthAssessmentParamsSchema,
        querystring: healthAssessmentQuerySchema,
      },
    },
    (request, reply) =>
      handleHealthAssessment(
        request as unknown as HealthAssessmentRequest,
        reply,
      ),
  );

  // POST /pillar-ai/projects/:projectId/health-assessment — Project AI Health Score & Assessment (Trigger fresh)
  fastify.post<{
    Params: HealthAssessmentParams;
    Querystring: HealthAssessmentQuery;
    Body: HealthAssessmentBody;
  }>(
    "/projects/:projectId/health-assessment",
    {
      schema: {
        tags: aiTags,
        summary:
          "Comprehensive Project AI Health Score & Assessment (Trigger fresh)",
        params: healthAssessmentParamsSchema,
        querystring: healthAssessmentQuerySchema,
        body: healthAssessmentBodySchema,
      },
    },
    (request, reply) => handleHealthAssessment(request, reply),
  );

  // POST /pillar-ai/stream/ticket — Generate short-lived SSE stream ticket
  fastify.post(
    "/stream/ticket",
    {
      schema: {
        tags: aiTags,
        summary: "Generate short-lived SSE stream ticket",
      },
    },
    async (request, reply) => {
      const authHeader = request.headers.authorization;
      if (!authHeader) {
        return reply.unauthorized("Missing authorization header");
      }

      const ticket = randomBytes(32).toString("hex");
      await redis.set(`ticket:pillar-ai:${ticket}`, authHeader, "EX", 30);
      return { ticket };
    },
  );

  // GET /pillar-ai/stream — Real-time Server-Sent Events stream for Intelligence Cards
  fastify.get<{
    Querystring: StreamTicketQuery;
  }>(
    "/stream",
    {
      schema: {
        tags: aiTags,
        summary: "Real-time Server-Sent Events stream for Intelligence Cards",
        querystring: streamTicketQuerySchema,
      },
      onRequest: async (request) => {
        const ticket = request.query.ticket;
        if (ticket && !request.headers.authorization) {
          const authHeader = await redis.get(`ticket:pillar-ai:${ticket}`);
          if (authHeader) {
            request.headers.authorization = authHeader;
            await redis.del(`ticket:pillar-ai:${ticket}`);
          }
        }
      },
    },
    async (request, reply) => {
      const tenantId = request.tenantId;

      if (!tenantId) {
        return reply.badRequest("Tenant context is required for SSE stream");
      }

      reply.raw.setHeader("Content-Type", "text/event-stream");
      reply.raw.setHeader("Cache-Control", "no-cache");
      reply.raw.setHeader("Connection", "keep-alive");
      reply.raw.setHeader(
        "Access-Control-Allow-Origin",
        serverConfig.corsOrigin[0] ?? "*",
      );
      reply.raw.flushHeaders();

      // Send initial connection successful message
      reply.raw.write('data: {"type":"CONNECTED"}\n\n');

      // Subscribe to Redis channel for this tenant
      const subscriber = createRedisConnection();
      const channel = `pillar-ai:cards:${tenantId}`;

      await subscriber.subscribe(channel);

      subscriber.on("message", (ch, message) => {
        if (ch === channel) {
          reply.raw.write(`data: ${message}\n\n`);
        }
      });

      // Keep connection alive with comment pings every 30 seconds
      const keepAlive = setInterval(() => {
        reply.raw.write(":\n\n");
      }, 30000);

      request.raw.on("close", () => {
        clearInterval(keepAlive);
        subscriber.unsubscribe(channel).catch(() => {});
        subscriber.quit().catch(() => {});
      });
    },
  );
};
