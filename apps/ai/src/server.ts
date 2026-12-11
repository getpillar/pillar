import crypto from "node:crypto";
import * as Sentry from "@sentry/node";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import sensible from "@fastify/sensible";
import { z } from "zod";
import {
  authorizeMetricsRequest,
  configureOtlpTracer,
  createTraceSpan,
  defaultOtlpExporter,
  getActiveTraceContext,
  monitoringConfig,
  pillarAIConfig,
  PROMETHEUS_CONTENT_TYPE,
  resolveTraceContextFromHeaders,
  serverConfig,
  shutdownOtlpTracer,
  traceContext,
  type TraceSpan,
} from "@pillar/config";
import { prisma, setDbLogger, tenantContext } from "@pillar/database";
import { Role } from "@pillar/shared";
import { logger } from "./common/logger.js";
import {
  aiMetrics,
  closeAIMetricsResources,
  recordLlmMetrics,
} from "./common/metrics.js";
import { redis } from "./common/redis.js";
import { shouldStartPillarAIServer } from "./common/startup-guard.js";
import {
  llmCircuitBreaker,
  isProviderOutageError,
} from "./common/circuit-breaker.js";
import { traceAsync, formatTraceparent } from "./common/tracer.js";
import {
  sanitizeInputText,
  validateOutput,
  filterOutputContent,
} from "./domain/guardrails.js";
import { buildChatPrompt } from "./domain/prompt-templates.js";
import { formatProjectMemoryContext } from "./domain/project-memory.service.js";
import { formatOrgLearningContext } from "./domain/org-learning.service.js";
import { computePromptHash } from "./domain/prompt-hash.js";
import {
  getCachedChatResponse,
  setCachedChatResponse,
} from "./domain/prompt-cache.service.js";
import { constructionPMAgent } from "./mastra/agents/construction-pm.agent.js";
import { ingestDocumentChunks } from "./domain/embedding.service.js";
import { processHumanApproval } from "./domain/autonomous-approval.service.js";
import { evaluateProjectAIHealth } from "./domain/project-health-evaluator.service.js";
import {
  aiAuthPlugin,
  getUserAllowedProjectIds,
  requireChatRole,
  verifyProjectAccess,
} from "./common/auth.js";
import {
  checkTenantRateLimit,
  checkTenantBudget,
  recordTenantTokenUsage,
} from "./common/tenant-budget.service.js";
import {
  acquireTenantConcurrency,
  releaseTenantConcurrency,
} from "./common/tenant-concurrency.js";
import {
  chatRequestBodySchema,
  documentEmbedBodySchema,
  cardApproveBodySchema,
  projectHealthAssessmentParamsSchema,
  projectHealthAssessmentQuerySchema,
  projectHealthAssessmentBodySchema,
} from "./common/validation.schemas.js";

setDbLogger(logger);

const isTestRuntime = serverConfig.isTest || process.env.VITEST === "true";

if (monitoringConfig.sentryDsn && !isTestRuntime) {
  Sentry.init({
    dsn: monitoringConfig.sentryDsn,
    environment: serverConfig.nodeEnv,
    tracesSampleRate:
      monitoringConfig.sentryTracesSampleRate ??
      (serverConfig.nodeEnv === "production" ? 0.1 : 1.0),
  });
}

export const DEFAULT_BODY_LIMIT = 1_048_576; // 1MB

let cachedDbStatus: { status: string; expiresAt: number } | null = null;
const HEALTH_CACHE_TTL_MS = 5_000; // 5s DB check cache for liveness probes

export async function buildApp() {
  configureOtlpTracer({
    serviceName: monitoringConfig.otelServiceName || "pillar-ai",
  });

  const requestTraceSpans = new WeakMap<object, TraceSpan>();

  const app = Fastify({
    loggerInstance: logger,
    genReqId: (req) => {
      const headerReqId = req.headers["x-request-id"];
      if (typeof headerReqId === "string" && headerReqId.trim() !== "") {
        return headerReqId.trim();
      }
      return crypto.randomUUID();
    },
    bodyLimit: DEFAULT_BODY_LIMIT,
    trustProxy: serverConfig.trustedProxies,
  });

  // Propagate W3C traceparent + AsyncLocalStorage tenant/telemetry context across request lifecycle
  app.addHook("onRequest", (request, reply, done) => {
    const incoming = resolveTraceContextFromHeaders(
      request.headers as Record<string, string | string[] | undefined>,
      request.id,
    );
    const span = createTraceSpan(
      `${request.method} ${request.url.split("?")[0] || "/"}`,
      {
        "http.method": request.method,
        "http.target": request.url,
      },
      incoming.parentSpanId,
      incoming.traceId,
      {
        kind: "SERVER",
        reqId: incoming.reqId,
        sampled: incoming.sampled,
      },
    );
    requestTraceSpans.set(request, span);
    reply.header(
      "traceparent",
      formatTraceparent(span.traceId, span.spanId, span.sampled),
    );
    if (incoming.reqId) {
      reply.header("x-request-id", incoming.reqId);
    }

    traceContext.run(
      {
        traceId: span.traceId,
        spanId: span.spanId,
        parentSpanId: span.parentSpanId,
        reqId: span.reqId,
        sampled: span.sampled,
      },
      () => {
        tenantContext.run(
          {
            tenantId: undefined,
            userId: undefined,
            telemetry: { queryCount: 0, slowQueries: 0, querySignatures: {} },
          },
          done,
        );
      },
    );
  });

  app.addHook("onResponse", (request, reply, done) => {
    const store = tenantContext.getStore();
    const span = requestTraceSpans.get(request);
    const routeLabel =
      request.routeOptions?.url || request.url.split("?")[0] || "unmatched";

    if (span) {
      span.endTime = Date.now();
      span.endHrTimeNs = process.hrtime.bigint();
      span.durationMs = span.endTime - span.startTime;
      span.attributes["http.route"] = routeLabel;
      span.attributes["http.status_code"] = reply.statusCode;
      if (request.tenantId) {
        span.attributes["pillar.tenant_id"] = request.tenantId;
      }
      if (reply.statusCode >= 500) {
        span.status = "ERROR";
        span.attributes.error = `HTTP ${reply.statusCode}`;
      }
      defaultOtlpExporter.recordSpan(span, "pillar-ai");
    }

    if (routeLabel !== "/metrics") {
      const durationSec = span
        ? Number(
            (span.endHrTimeNs ?? process.hrtime.bigint()) - span.startHrTimeNs,
          ) / 1e9
        : 0;
      aiMetrics.httpRequestsTotal.inc({
        service: "pillar-ai",
        method: request.method,
        route: routeLabel,
        status_code: String(reply.statusCode),
      });
      aiMetrics.httpRequestDurationSeconds.observe(durationSec, {
        service: "pillar-ai",
        method: request.method,
        route: routeLabel,
      });
      if (reply.statusCode >= 500) {
        aiMetrics.httpErrors5xxTotal.inc({
          service: "pillar-ai",
          method: request.method,
          route: routeLabel,
        });
      }
    }

    if (store?.telemetry && store.telemetry.queryCount > 0) {
      aiMetrics.dbQueriesTotal.inc(
        { service: "pillar-ai" },
        store.telemetry.queryCount,
      );
      if (store.telemetry.slowQueries > 0) {
        aiMetrics.dbSlowQueriesTotal.inc(
          { service: "pillar-ai" },
          store.telemetry.slowQueries,
        );
      }
    }
    done();
  });

  await app.register(helmet, {
    hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
  });
  await app.register(cors, {
    origin: serverConfig.corsOrigin,
    credentials: true,
  });
  await app.register(sensible);

  // Centralized Error Handler for Zod Validation, Payload Size Limits & Sentry Capture
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof z.ZodError) {
      return reply.status(400).send({
        statusCode: 400,
        error: "Bad Request",
        message: "Validation failed",
        details: error.flatten().fieldErrors,
      });
    }

    const err = error as {
      statusCode?: number;
      code?: string;
      message?: string;
    };
    if (err.statusCode === 413 || err.code === "FST_ERR_CTP_BODY_TOO_LARGE") {
      return reply.status(413).send({
        statusCode: 413,
        error: "Payload Too Large",
        message: "Request body exceeds the maximum permitted size of 1MB",
      });
    }

    const statusCode = err.statusCode ?? 500;
    if (statusCode >= 500) {
      request.log.error({ err: error }, "[PillarAI] Unhandled server error");
      const activeTrace = getActiveTraceContext();
      Sentry.withScope((scope) => {
        if (request.userId) scope.setUser({ id: request.userId });
        if (request.tenantId) scope.setTag("tenantId", request.tenantId);
        if (activeTrace) {
          scope.setTag("traceId", activeTrace.traceId);
          scope.setTag("spanId", activeTrace.spanId);
        }
        scope.setTag("reqId", request.id);
        scope.setExtra("route", request.routeOptions?.url || request.url);
        Sentry.captureException(error);
      });
    }

    return reply.send(error);
  });

  await app.register(aiAuthPlugin);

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

  // Liveness probe (GET /health/live)
  app.get("/health/live", async () => {
    return { status: "ok", service: "pillar-ai" };
  });

  // Prometheus metrics endpoint (internal / VPC / optional bearer token protected)
  app.get("/metrics", async (request, reply) => {
    if (
      !authorizeMetricsRequest(
        request.headers.authorization,
        monitoringConfig.metricsAuthToken,
      )
    ) {
      return reply.status(401).send({
        statusCode: 401,
        error: "Unauthorized",
        message: "Invalid metrics token",
      });
    }
    const body = await aiMetrics.render();
    return reply
      .header("Content-Type", PROMETHEUS_CONTENT_TYPE)
      .header("Cache-Control", "no-store")
      .send(body);
  });

  // Readiness probe (GET /health/ready) - returns 503 when PostgreSQL or Redis fails
  app.get("/health/ready", async (_request, reply) => {
    const PROBE_TIMEOUT_MS = 2000;
    const withTimeout = async <T>(p: Promise<T>, msg: string): Promise<T> => {
      let timer: NodeJS.Timeout | undefined;
      try {
        return await Promise.race([
          p,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(msg)), PROBE_TIMEOUT_MS);
            timer.unref();
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    };

    let dbStatus: "healthy" | "unhealthy" = "unhealthy";
    let dbMessage: string | undefined;
    try {
      await withTimeout(prisma.$queryRaw`SELECT 1`, "Database probe timed out");
      dbStatus = "healthy";
    } catch (err) {
      dbMessage = err instanceof Error ? err.message : String(err);
    }

    let redisStatus: "healthy" | "unhealthy" = "unhealthy";
    let redisMessage: string | undefined;
    try {
      const currentStatus = (redis as { status?: string }).status;
      if (
        currentStatus === "reconnecting" ||
        currentStatus === "close" ||
        currentStatus === "end"
      ) {
        throw new Error(`Redis connection is ${currentStatus}`);
      }
      const pong = await withTimeout(redis.ping(), "Redis probe timed out");
      if (pong === "PONG") {
        redisStatus = "healthy";
      } else {
        redisMessage = `Unexpected Redis ping response: ${pong}`;
      }
    } catch (err) {
      redisMessage = err instanceof Error ? err.message : String(err);
    }

    const ready = dbStatus === "healthy" && redisStatus === "healthy";
    return reply.status(ready ? 200 : 503).send({
      status: ready ? "ok" : "unhealthy",
      service: "pillar-ai",
      enabled: pillarAIConfig.enabled,
      db: dbStatus === "healthy" ? "ok" : "error",
      redis: redisStatus === "healthy" ? "ok" : "error",
      services: {
        database: {
          status: dbStatus,
          ...(dbMessage ? { message: dbMessage } : {}),
        },
        redis: {
          status: redisStatus,
          ...(redisMessage ? { message: redisMessage } : {}),
        },
      },
      circuitBreaker: llmCircuitBreaker.getStats(),
      timestamp: new Date().toISOString(),
    });
  });

  // Conversational AI Endpoint (POST /chat)
  app.post<{
    Body: {
      tenantId?: string;
      userId?: string;
      projectId: string;
      message: string;
      stream?: boolean;
      history?: Array<{
        role: "user" | "assistant" | "system";
        content: string;
      }>;
    };
  }>("/chat", { preHandler: [requireChatRole] }, async (request, reply) => {
    const validatedBody = chatRequestBodySchema.parse(request.body || {});
    const tenantId = request.tenantId || validatedBody.tenantId;
    const userId = request.userId || validatedBody.userId;
    const { projectId, message, history, stream } = validatedBody;

    if (!tenantId) {
      return reply.badRequest("tenantId is required");
    }

    if (!(await verifyProjectAccess(request, reply, projectId))) {
      return reply;
    }

    // 1. Per-tenant rate limit check (max 20 requests per minute)
    const rateLimit = await checkTenantRateLimit(tenantId);
    if (!rateLimit.allowed) {
      reply.header("Retry-After", String(rateLimit.retryAfterSeconds));
      return reply.status(429).send({
        statusCode: 429,
        error: "Too Many Requests",
        message:
          "Tenant rate limit exceeded: maximum 20 chat requests per minute",
        retryAfter: rateLimit.retryAfterSeconds,
      });
    }

    // 2. Per-tenant monthly token and spend budget check
    const budget = await checkTenantBudget(tenantId);
    if (!budget.allowed) {
      return reply.status(429).send({
        statusCode: 429,
        error: "Too Many Requests",
        message:
          budget.reason ||
          "Monthly AI token budget exhausted. Contact administrator to upgrade.",
        currentTokens: budget.currentTokens,
        tokenBudget: budget.tokenBudget,
        currentSpendUsd: budget.currentSpendUsd,
        spendCapUsd: budget.spendCapUsd,
      });
    }

    // 3. Per-tenant concurrency check (max 5 concurrent requests)
    const acquiredConcurrency = await acquireTenantConcurrency(tenantId);
    if (!acquiredConcurrency) {
      return reply.status(429).send({
        statusCode: 429,
        error: "Too Many Requests",
        message:
          "Tenant concurrency limit reached: maximum 5 concurrent requests allowed",
      });
    }

    try {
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

      const traceparentHeader = request.headers.traceparent as
        | string
        | undefined;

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

          const sanitizedMessage = sanitizeInputText(message);
          const sanitizedHistory = history
            ? history.map((msg) => ({
                role: msg.role,
                content: sanitizeInputText(msg.content),
              }))
            : undefined;

          const allowedProjectIds =
            !request.isM2M &&
            request.userRole !== Role.Owner &&
            request.userRole !== Role.Admin &&
            userId
              ? await getUserAllowedProjectIds(tenantId, userId)
              : undefined;

          const [memoryContext, orgLearningContext] = await tenantContext.run(
            {
              ...(tenantContext.getStore() ?? {}),
              tenantId,
              userId,
              allowedProjectIds,
            },
            () =>
              Promise.all([
                formatProjectMemoryContext(tenantId, projectId),
                formatOrgLearningContext(tenantId),
              ]),
          );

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
              await tenantContext.run(
                { tenantId, userId, allowedProjectIds },
                async () => {
                  const streamResult = await constructionPMAgent.stream(
                    prompt,
                    {
                      abortSignal: controller.signal,
                    },
                  );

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
                      const usageObj = usage as Record<
                        string,
                        number | undefined
                      >;
                      inputTokens =
                        usageObj.promptTokens ?? usageObj.inputTokens;
                      outputTokens =
                        usageObj.completionTokens ?? usageObj.outputTokens;
                      if (
                        inputTokens !== undefined &&
                        outputTokens !== undefined
                      ) {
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
                },
              );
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
            const streamModelUsed =
              (constructionPMAgent.model as string) ||
              "google/gemini-2.5-flash";

            recordLlmMetrics({
              model: streamModelUsed,
              status,
              cached: false,
              durationMs,
              inputTokens,
              outputTokens,
              estimatedCostUsd,
            });

            const runLog = await prisma.pillarAIRunLog.create({
              data: {
                tenantId,
                projectId,
                triggerEventId: null,
                status,
                durationMs,
                modelUsed: streamModelUsed,
                promptHash,
                inputTokens: inputTokens ?? null,
                outputTokens: outputTokens ?? null,
                estimatedCostUsd: estimatedCostUsd ?? null,
                error: errorMsg || null,
              },
            });

            const totalStreamTokens = (inputTokens || 0) + (outputTokens || 0);
            if (
              totalStreamTokens > 0 ||
              (estimatedCostUsd && estimatedCostUsd > 0)
            ) {
              await recordTenantTokenUsage(
                tenantId,
                totalStreamTokens,
                estimatedCostUsd || 0,
              );
            }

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
            const cachedModelUsed =
              cachedResult.modelUsed || "google/gemini-2.5-flash";
            recordLlmMetrics({
              model: cachedModelUsed,
              status: "cache_hit",
              cached: true,
              durationMs,
            });
            const runLog = await prisma.pillarAIRunLog.create({
              data: {
                tenantId,
                projectId,
                triggerEventId: null,
                status: "cache_hit",
                durationMs,
                modelUsed: cachedModelUsed,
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
            await tenantContext.run(
              { tenantId, userId, allowedProjectIds },
              async () => {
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
              },
            );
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
            if (
              isProviderOutageError(err) &&
              !llmCircuitBreaker.isAvailable()
            ) {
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
          const chatModelUsed =
            (constructionPMAgent.model as string) || "google/gemini-2.5-flash";

          recordLlmMetrics({
            model: chatModelUsed,
            status,
            cached: false,
            durationMs,
            inputTokens,
            outputTokens,
            estimatedCostUsd,
          });

          const runLog = await prisma.pillarAIRunLog.create({
            data: {
              tenantId,
              projectId,
              triggerEventId: null,
              status,
              durationMs,
              modelUsed: chatModelUsed,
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

          const totalNonStreamTokens = (inputTokens || 0) + (outputTokens || 0);
          if (
            totalNonStreamTokens > 0 ||
            (estimatedCostUsd && estimatedCostUsd > 0)
          ) {
            await recordTenantTokenUsage(
              tenantId,
              totalNonStreamTokens,
              estimatedCostUsd || 0,
            );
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
    } finally {
      await releaseTenantConcurrency(tenantId);
    }
  });

  // RAG Document Embedding Ingestion Endpoint (POST /documents/embed)
  app.post<{
    Body: {
      tenantId?: string;
      projectId?: string;
      documentId: string;
      documentName: string;
      documentType?: string;
      content: string;
    };
  }>(
    "/documents/embed",
    { preHandler: [requireChatRole] },
    async (request, reply) => {
      const validatedBody = documentEmbedBodySchema.parse(request.body || {});
      const tenantId = request.tenantId || validatedBody.tenantId;
      const { projectId, documentId, documentName, documentType, content } =
        validatedBody;

      if (!tenantId) {
        return reply.badRequest("tenantId is required");
      }

      if (projectId) {
        if (!(await verifyProjectAccess(request, reply, projectId))) {
          return reply;
        }
      } else if (
        !request.isM2M &&
        request.userRole !== Role.Owner &&
        request.userRole !== Role.Admin
      ) {
        return reply.forbidden(
          "Project ID is required for non-admin document ingestion",
        );
      }

      const traceparentHeader = request.headers.traceparent as
        | string
        | undefined;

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
    },
  );

  // Human-in-the-Loop Intelligence Card Approval Endpoint (POST /cards/approve)
  app.post<{
    Body: {
      tenantId?: string;
      userId?: string;
      cardId: string;
      decision: "approve" | "reject";
      notes?: string;
    };
  }>(
    "/cards/approve",
    { preHandler: [requireChatRole] },
    async (request, reply) => {
      const validatedBody = cardApproveBodySchema.parse(request.body || {});
      const tenantId = request.tenantId || validatedBody.tenantId;
      const userId = request.userId || validatedBody.userId;
      const { cardId, decision, notes } = validatedBody;

      if (!tenantId || !userId) {
        return reply.badRequest("tenantId and userId are required");
      }

      if (
        !request.isM2M &&
        request.userRole !== Role.Owner &&
        request.userRole !== Role.Admin
      ) {
        const card = await tenantContext.run(
          { ...(tenantContext.getStore() ?? {}), tenantId, userId },
          () =>
            prisma.intelligenceCard.findFirst({
              where: { id: cardId, tenantId },
              select: { id: true, projectId: true },
            }),
        );

        if (!card) {
          return reply.notFound(`IntelligenceCard '${cardId}' not found`);
        }

        if (!(await verifyProjectAccess(request, reply, card.projectId))) {
          return reply;
        }
      }

      const traceparentHeader = request.headers.traceparent as
        | string
        | undefined;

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
    },
  );

  // Project AI Health Assessment Endpoint (GET & POST /projects/:projectId/health-assessment)
  app.route<{
    Params: { projectId: string };
    Querystring: { tenantId?: string; forceFreshAi?: string };
    Body: { tenantId?: string; forceFreshAi?: boolean };
  }>({
    method: ["GET", "POST"],
    url: "/projects/:projectId/health-assessment",
    preHandler: [requireChatRole],
    handler: async (request, reply) => {
      const { projectId } = projectHealthAssessmentParamsSchema.parse(
        request.params,
      );
      const query = projectHealthAssessmentQuerySchema.parse(
        request.query || {},
      );
      const parsedBody = projectHealthAssessmentBodySchema.parse(
        request.body || undefined,
      );
      const tenantId =
        request.tenantId ||
        parsedBody?.tenantId ||
        query?.tenantId ||
        (request.headers["x-tenant-id"] as string);
      const forceFreshAi =
        parsedBody?.forceFreshAi ?? query?.forceFreshAi === "true";

      if (!tenantId) {
        return reply.badRequest("tenantId is required");
      }

      if (!(await verifyProjectAccess(request, reply, projectId))) {
        return reply;
      }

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
    await closeAIMetricsResources();
    await shutdownOtlpTracer();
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
  start().catch((err) => {
    logger.fatal(
      { err },
      "[PillarAI] Server startup aborted due to fatal configuration or boot error",
    );
    process.exit(1);
  });
}
