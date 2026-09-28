import crypto from "node:crypto";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import sensible from "@fastify/sensible";
import { pillarAIConfig, serverConfig } from "@pillar/config";
import { prisma, setDbLogger } from "@pillar/database";
import { logger } from "./common/logger.js";
import { shouldStartPillarAIServer } from "./common/startup-guard.js";
import {
  llmCircuitBreaker,
  isProviderOutageError,
} from "./common/circuit-breaker.js";

setDbLogger(logger);

let cachedDbStatus: { status: string; expiresAt: number } | null = null;
const HEALTH_CACHE_TTL_MS = 5_000; // 5s DB check cache for liveness probes

export async function buildApp() {
  const app = Fastify({
    loggerInstance: logger,
    genReqId: () => crypto.randomUUID(),
  });

  await app.register(helmet, {
    hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
  });
  await app.register(cors, {
    origin: serverConfig.corsOrigin,
    credentials: true,
  });
  await app.register(sensible);

  // Health check endpoint
  app.get("/health", async () => {
    let dbStatus = "unknown";
    const now = Date.now();

    if (cachedDbStatus && cachedDbStatus.expiresAt > now) {
      dbStatus = cachedDbStatus.status;
    } else {
      try {
        await prisma.$queryRaw`SELECT 1`;
        dbStatus = "healthy";
      } catch {
        dbStatus = "unhealthy";
      }
      cachedDbStatus = {
        status: dbStatus,
        expiresAt: now + HEALTH_CACHE_TTL_MS,
      };
    }

    return {
      status: "ok",
      service: "pillar-ai",
      enabled: pillarAIConfig.enabled,
      database: dbStatus,
      circuitBreaker: llmCircuitBreaker.getStats(),
      timestamp: new Date().toISOString(),
    };
  });

  // Conversational AI Endpoint (POST /chat)
  app.post<{
    Body: {
      tenantId: string;
      userId?: string;
      projectId: string;
      message: string;
      stream?: boolean;
      history?: Array<{
        role: "user" | "assistant" | "system";
        content: string;
      }>;
    };
  }>("/chat", async (request, reply) => {
    const { tenantId, userId, projectId, message, history, stream } =
      request.body || {};

    if (!tenantId || !projectId || !message) {
      return reply.badRequest("tenantId, projectId, and message are required");
    }

    const isStreaming =
      Boolean(stream) ||
      (request.headers.accept?.includes("text/event-stream") ?? false);

    // Fast-fail if upstream LLM provider circuit breaker is OPEN
    if (!llmCircuitBreaker.isAvailable()) {
      const stats = llmCircuitBreaker.getStats();
      const remainingCooldownMs = Math.max(
        0,
        (stats.nextAttemptTime ?? 0) - Date.now(),
      );
      const remainingSeconds = Math.ceil(remainingCooldownMs / 1000);
      const errorMsg = `LLM Provider Circuit Breaker is OPEN. Upstream AI provider is experiencing an outage. Try again in ${remainingSeconds}s.`;

      request.log.warn(
        { tenantId, projectId, stats },
        "[CircuitBreaker] Fast-failing chat request because LLM circuit breaker is OPEN",
      );

      try {
        await prisma.pillarAIRunLog.create({
          data: {
            tenantId,
            projectId,
            triggerEventId: null,
            status: "circuit_breaker_open",
            durationMs: 0,
            modelUsed: "google/gemini-2.5-flash",
            promptHash: null,
            inputTokens: null,
            outputTokens: null,
            estimatedCostUsd: null,
            error: errorMsg,
          },
        });
      } catch (dbErr) {
        request.log.error(
          { dbErr },
          "Failed to persist circuit_breaker_open run log",
        );
      }

      if (isStreaming) {
        reply.raw.setHeader("Content-Type", "text/event-stream");
        reply.raw.setHeader("Cache-Control", "no-cache, no-transform");
        reply.raw.setHeader("Connection", "keep-alive");
        reply.raw.flushHeaders();
        reply.raw.write(
          `data: ${JSON.stringify({
            type: "error",
            error: errorMsg,
            code: "LLM_CIRCUIT_OPEN",
            circuitOpen: true,
          })}\n\n`,
        );
        reply.raw.write("data: [DONE]\n\n");
        reply.raw.end();
        return;
      }

      return reply.status(503).send({
        code: "LLM_CIRCUIT_OPEN",
        error: "Service Unavailable",
        message: errorMsg,
        circuitBreaker: stats,
      });
    }

    const { traceAsync, formatTraceparent } =
      await import("./common/tracer.js");
    const traceparentHeader = request.headers.traceparent as string | undefined;

    return traceAsync(
      {
        name: isStreaming ? "http-post-chat-stream" : "http-post-chat",
        traceparent: traceparentHeader,
        attributes: {
          tenantId,
          projectId,
          userId: userId || "anonymous",
          isStreaming: String(isStreaming),
        },
      },
      async (span) => {
        reply.header(
          "traceparent",
          formatTraceparent(span.traceId, span.spanId),
        );

        const { sanitizeInputText, validateOutput, filterOutputContent } =
          await import("./domain/guardrails.js");
        const { buildChatPrompt } =
          await import("./domain/prompt-templates.js");
        const { formatProjectMemoryContext } =
          await import("./domain/project-memory.service.js");
        const { formatOrgLearningContext } =
          await import("./domain/org-learning.service.js");
        const { computePromptHash } = await import("./domain/prompt-hash.js");
        const { getCachedChatResponse, setCachedChatResponse } =
          await import("./domain/prompt-cache.service.js");
        const { constructionPMAgent } =
          await import("./mastra/agents/construction-pm.agent.js");
        const { tenantContext } = await import("@pillar/database");
        const { z } = await import("zod");

        const sanitizedMessage = sanitizeInputText(message);
        const sanitizedHistory = history
          ? history.map((msg) => ({
              role: msg.role,
              content: sanitizeInputText(msg.content),
            }))
          : undefined;

        const [memoryContext, orgLearningContext] = await Promise.all([
          formatProjectMemoryContext(tenantId, projectId),
          formatOrgLearningContext(tenantId),
        ]);

        const prompt = buildChatPrompt(
          sanitizedMessage,
          projectId,
          tenantId,
          sanitizedHistory,
          memoryContext,
          orgLearningContext,
        );
        const promptHash = computePromptHash(prompt);
        span.attributes.promptHash = promptHash;

        const startTime = Date.now();
        let status = "success";
        let errorMsg: string | undefined;
        let responseText = "";
        let inputTokens: number | undefined;
        let outputTokens: number | undefined;
        let estimatedCostUsd: number | undefined;

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30_000);

        if (isStreaming) {
          reply.raw.setHeader("Content-Type", "text/event-stream");
          reply.raw.setHeader("Cache-Control", "no-cache, no-transform");
          reply.raw.setHeader("Connection", "keep-alive");
          reply.raw.flushHeaders();

          request.raw.on("close", () => {
            if (!controller.signal.aborted) {
              controller.abort();
            }
          });

          try {
            await tenantContext.run({ tenantId, userId }, async () => {
              const streamResult = await constructionPMAgent.stream(prompt, {
                abortSignal: controller.signal,
              });

              for await (const chunk of streamResult.textStream) {
                if (chunk) {
                  responseText += chunk;
                  reply.raw.write(
                    `data: ${JSON.stringify({ type: "token", token: chunk })}\n\n`,
                  );
                }
              }

              validateOutput(
                responseText,
                z.string().min(1, "LLM agent output text cannot be empty"),
              );

              const filterResult = filterOutputContent(responseText);
              if (filterResult.hasPii || filterResult.hasSecrets) {
                app.log.warn(
                  {
                    tenantId,
                    projectId,
                    detectedTypes: filterResult.detectedTypes,
                    matchCount: filterResult.matchCount,
                  },
                  "[Guardrail Warning] Sensitive PII or secrets detected and sanitized in streaming chat response",
                );
                responseText = filterResult.filteredText;
              }

              llmCircuitBreaker.recordSuccess();

              try {
                const usage = await streamResult.usage;
                if (usage) {
                  const usageObj = usage as Record<string, number | undefined>;
                  inputTokens = usageObj.promptTokens ?? usageObj.inputTokens;
                  outputTokens =
                    usageObj.completionTokens ?? usageObj.outputTokens;
                  if (inputTokens !== undefined && outputTokens !== undefined) {
                    estimatedCostUsd = Number(
                      (
                        inputTokens * 0.00000015 +
                        outputTokens * 0.0000006
                      ).toFixed(6),
                    );
                  }
                }
              } catch {
                // Usage may be unavailable if stream was aborted
              }
            });
          } catch (err: unknown) {
            errorMsg = (err as Error).message || String(err);
            status = errorMsg.includes("Guardrail")
              ? "guardrail_rejected"
              : "failed";
            if (isProviderOutageError(err)) {
              llmCircuitBreaker.recordFailure(err);
            }
            app.log.error(
              { err, tenantId, projectId },
              "Error during conversational AI streaming chat reasoning",
            );
            reply.raw.write(
              `data: ${JSON.stringify({ type: "error", error: errorMsg })}\n\n`,
            );
          } finally {
            clearTimeout(timeoutId);
          }

          const durationMs = Date.now() - startTime;

          const runLog = await prisma.pillarAIRunLog.create({
            data: {
              tenantId,
              projectId,
              triggerEventId: null,
              status,
              durationMs,
              modelUsed:
                (constructionPMAgent.model as string) ||
                "google/gemini-2.5-flash",
              promptHash,
              inputTokens: inputTokens ?? null,
              outputTokens: outputTokens ?? null,
              estimatedCostUsd: estimatedCostUsd ?? null,
              error: errorMsg || null,
            },
          });

          if (status === "success") {
            reply.raw.write(
              `data: ${JSON.stringify({
                type: "done",
                response: responseText,
                usage: {
                  inputTokens,
                  outputTokens,
                  estimatedCostUsd,
                },
                runId: runLog.id,
                durationMs,
                timestamp: new Date().toISOString(),
              })}\n\n`,
            );
          }

          reply.raw.write("data: [DONE]\n\n");
          reply.raw.end();
          return;
        }

        // Non-streaming: Check prompt-level deduplication cache
        const cachedResult = await getCachedChatResponse(
          tenantId,
          projectId,
          promptHash,
        );

        if (cachedResult) {
          app.log.info(
            { tenantId, projectId, promptHash },
            "[PromptCache] Cache hit for promptHash. Returning cached LLM response (AI-2)",
          );

          const durationMs = Date.now() - startTime;
          const runLog = await prisma.pillarAIRunLog.create({
            data: {
              tenantId,
              projectId,
              triggerEventId: null,
              status: "cache_hit",
              durationMs,
              modelUsed: cachedResult.modelUsed || "google/gemini-2.5-flash",
              promptHash,
              inputTokens: 0,
              outputTokens: 0,
              estimatedCostUsd: 0,
              error: null,
            },
          });

          return {
            response: cachedResult.response,
            usage: cachedResult.usage || {
              inputTokens: 0,
              outputTokens: 0,
              estimatedCostUsd: 0,
            },
            runId: runLog.id,
            cached: true,
            timestamp: new Date().toISOString(),
          };
        }

        // Cache miss: Execute agent reasoning
        try {
          await tenantContext.run({ tenantId, userId }, async () => {
            const response = await constructionPMAgent.generate(prompt, {
              abortSignal: controller.signal,
            });

            responseText = response?.text || "";

            validateOutput(
              responseText,
              z.string().min(1, "LLM agent output text cannot be empty"),
            );

            const filterResult = filterOutputContent(responseText);
            if (filterResult.hasPii || filterResult.hasSecrets) {
              app.log.warn(
                {
                  tenantId,
                  projectId,
                  detectedTypes: filterResult.detectedTypes,
                  matchCount: filterResult.matchCount,
                },
                "[Guardrail Warning] Sensitive PII or secrets detected and sanitized in chat response",
              );
              responseText = filterResult.filteredText;
            }

            llmCircuitBreaker.recordSuccess();

            if (response && response.usage) {
              const usageObj = response.usage as Record<
                string,
                number | undefined
              >;
              inputTokens = usageObj.promptTokens ?? usageObj.inputTokens;
              outputTokens = usageObj.completionTokens ?? usageObj.outputTokens;

              if (inputTokens !== undefined && outputTokens !== undefined) {
                estimatedCostUsd = Number(
                  (inputTokens * 0.00000015 + outputTokens * 0.0000006).toFixed(
                    6,
                  ),
                );
              }
            }
          });
        } catch (err: unknown) {
          errorMsg = (err as Error).message || String(err);
          status = errorMsg.includes("Guardrail")
            ? "guardrail_rejected"
            : "failed";
          if (isProviderOutageError(err)) {
            llmCircuitBreaker.recordFailure(err);
          }
          app.log.error(
            { err, tenantId, projectId },
            "Error during conversational AI chat reasoning",
          );
          if (isProviderOutageError(err) && !llmCircuitBreaker.isAvailable()) {
            return reply.status(503).send({
              code: "LLM_CIRCUIT_OPEN",
              error: "Service Unavailable",
              message: errorMsg,
              circuitBreaker: llmCircuitBreaker.getStats(),
            });
          }
          return reply.internalServerError(errorMsg);
        } finally {
          clearTimeout(timeoutId);
        }

        const durationMs = Date.now() - startTime;

        const runLog = await prisma.pillarAIRunLog.create({
          data: {
            tenantId,
            projectId,
            triggerEventId: null,
            status,
            durationMs,
            modelUsed:
              (constructionPMAgent.model as string) ||
              "google/gemini-2.5-flash",
            promptHash,
            inputTokens: inputTokens ?? null,
            outputTokens: outputTokens ?? null,
            estimatedCostUsd: estimatedCostUsd ?? null,
            error: errorMsg || null,
          },
        });

        // Cache valid successful non-streaming responses for 15 minutes (AI-2)
        if (status === "success" && responseText) {
          await setCachedChatResponse(tenantId, projectId, promptHash, {
            response: responseText,
            usage: {
              inputTokens,
              outputTokens,
              estimatedCostUsd,
            },
            modelUsed:
              (constructionPMAgent.model as string) ||
              "google/gemini-2.5-flash",
            cachedAt: new Date().toISOString(),
          });
        }

        return {
          response: responseText,
          usage: {
            inputTokens,
            outputTokens,
            estimatedCostUsd,
          },
          runId: runLog.id,
          cached: false,
          timestamp: new Date().toISOString(),
        };
      },
    );
  });

  // RAG Document Embedding Ingestion Endpoint (POST /documents/embed)
  app.post<{
    Body: {
      tenantId: string;
      projectId?: string;
      documentId: string;
      documentName: string;
      documentType?: string;
      content: string;
    };
  }>("/documents/embed", async (request, reply) => {
    const {
      tenantId,
      projectId,
      documentId,
      documentName,
      documentType,
      content,
    } = request.body || {};

    if (!tenantId || !documentId || !documentName || !content) {
      return reply.badRequest(
        "tenantId, documentId, documentName, and content are required",
      );
    }

    const { traceAsync, formatTraceparent } =
      await import("./common/tracer.js");
    const traceparentHeader = request.headers.traceparent as string | undefined;

    return traceAsync(
      {
        name: "http-post-documents-embed",
        traceparent: traceparentHeader,
        attributes: {
          tenantId,
          projectId: projectId || "none",
          documentId,
          documentName,
        },
      },
      async (span) => {
        reply.header(
          "traceparent",
          formatTraceparent(span.traceId, span.spanId),
        );

        const { ingestDocumentChunks } =
          await import("./domain/embedding.service.js");

        try {
          const { chunksIngested } = await ingestDocumentChunks({
            tenantId,
            projectId,
            documentId,
            documentName,
            documentType,
            content,
          });

          span.attributes.chunksIngested = chunksIngested;

          return {
            success: true,
            documentId,
            chunksIngested,
            message: `Successfully ingested ${chunksIngested} document vector chunks for RAG retrieval`,
          };
        } catch (err: unknown) {
          app.log.error(
            { err, tenantId, documentId },
            "Failed to ingest document chunks for vector search",
          );
          return reply.internalServerError(
            "Failed to ingest document embeddings",
          );
        }
      },
    );
  });

  // Human-in-the-Loop Intelligence Card Approval Endpoint (POST /cards/approve)
  app.post<{
    Body: {
      tenantId: string;
      userId: string;
      cardId: string;
      decision: "approve" | "reject";
      notes?: string;
    };
  }>("/cards/approve", async (request, reply) => {
    const { tenantId, userId, cardId, decision, notes } = request.body || {};

    if (!tenantId || !userId || !cardId || !decision) {
      return reply.badRequest(
        "tenantId, userId, cardId, and decision ('approve' | 'reject') are required",
      );
    }

    const { traceAsync, formatTraceparent } =
      await import("./common/tracer.js");
    const traceparentHeader = request.headers.traceparent as string | undefined;

    return traceAsync(
      {
        name: "http-post-cards-approve",
        traceparent: traceparentHeader,
        attributes: {
          tenantId,
          userId,
          cardId,
          decision,
        },
      },
      async (span) => {
        reply.header(
          "traceparent",
          formatTraceparent(span.traceId, span.spanId),
        );

        const { processHumanApproval } =
          await import("./domain/autonomous-approval.service.js");

        try {
          const result = await processHumanApproval({
            tenantId,
            userId,
            cardId,
            decision,
            notes,
          });

          span.attributes.status = result.status;

          return {
            success: true,
            cardId: result.cardId,
            status: result.status,
            reviewedById: result.reviewedById,
            reviewedAt: result.reviewedAt,
            summary: result.summary,
          };
        } catch (err: unknown) {
          const errorMsg = (err as Error).message || String(err);
          app.log.error(
            { err, tenantId, cardId },
            "Failed to process human PM intelligence card approval decision",
          );

          if (errorMsg.includes("not found")) {
            return reply.notFound(errorMsg);
          }
          if (errorMsg.includes("cannot be updated")) {
            return reply.badRequest(errorMsg);
          }
          return reply.internalServerError(
            "Failed to process card approval decision",
          );
        }
      },
    );
  });

  // Project AI Health Assessment Endpoint (GET & POST /projects/:projectId/health-assessment)
  app.route<{
    Params: { projectId: string };
    Querystring: { tenantId?: string; forceFreshAi?: string };
    Body: { tenantId?: string; forceFreshAi?: boolean };
  }>({
    method: ["GET", "POST"],
    url: "/projects/:projectId/health-assessment",
    handler: async (request, reply) => {
      const { projectId } = request.params;
      const tenantId =
        request.body?.tenantId ||
        request.query?.tenantId ||
        (request.headers["x-tenant-id"] as string);
      const forceFreshAi =
        request.body?.forceFreshAi ?? request.query?.forceFreshAi === "true";

      if (!tenantId) {
        return reply.badRequest("tenantId is required");
      }
      if (!projectId) {
        return reply.badRequest("projectId is required");
      }

      const { traceAsync, formatTraceparent } =
        await import("./common/tracer.js");
      const traceparentHeader = request.headers.traceparent as
        | string
        | undefined;

      return traceAsync(
        {
          name: "http-project-health-assessment",
          traceparent: traceparentHeader,
          attributes: { tenantId, projectId },
        },
        async (span) => {
          reply.header(
            "traceparent",
            formatTraceparent(span.traceId, span.spanId),
          );

          const { evaluateProjectAIHealth } =
            await import("./domain/project-health-evaluator.service.js");

          try {
            const assessment = await evaluateProjectAIHealth({
              tenantId,
              projectId,
              forceFreshAi,
            });

            span.attributes.compositeScore = assessment.compositeScore;
            span.attributes.status = assessment.status;

            return reply.send(assessment);
          } catch (err: unknown) {
            const errorMsg = (err as Error).message || String(err);
            app.log.error(
              { err, tenantId, projectId },
              "Failed to evaluate project AI health assessment",
            );

            if (errorMsg.includes("not found")) {
              return reply.notFound(errorMsg);
            }
            return reply.internalServerError(
              "Failed to evaluate project health assessment",
            );
          }
        },
      );
    },
  });

  app.addHook("onClose", async () => {
    await prisma.$disconnect();
  });

  return app;
}

const PORT = pillarAIConfig.port || 4100;
const HOST = serverConfig.host || "0.0.0.0";

export { shouldStartPillarAIServer };

export async function start() {
  if (!shouldStartPillarAIServer()) {
    process.exit(0);
  }

  const app = await buildApp();

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}. Shutting down PillarAI gracefully...`);
    try {
      await app.close();
      app.log.info("PillarAI server closed successfully");
      process.exit(0);
    } catch (err) {
      app.log.error(err, "Error during PillarAI graceful shutdown");
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  try {
    await app.listen({ port: PORT, host: HOST });
    app.log.info(`PillarAI Service running at http://${HOST}:${PORT}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

// Start if run directly
const isDirectExecution =
  import.meta.url === `file://${process.argv[1]}` ||
  Boolean(process.argv[1]?.endsWith("server.js")) ||
  Boolean(process.argv[1]?.endsWith("server.ts"));

if (isDirectExecution) {
  start();
}
