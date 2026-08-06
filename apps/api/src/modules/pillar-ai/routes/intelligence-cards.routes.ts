import { FastifyPluginAsync } from "fastify";
import { prisma, Prisma } from "@pillar/database";
import { pillarAIQueue } from "@/common/queues.js";
import { randomUUID, randomBytes } from "node:crypto";
import { redis, createRedisConnection } from "@/common/redis.js";
import { pillarAIConfig, serverConfig } from "@pillar/config";
import type {
  ChatMessage,
  AIChatResponse,
  EmbedDocumentInput,
  EmbedDocumentResponse,
  AICostAggregationResponse,
  ModelCostBreakdown,
  DailyCostBreakdown,
} from "@pillar/shared";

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

export const intelligenceCardRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /pillar-ai/costs — AI cost, token usage, and model performance aggregation
  fastify.get<{
    Querystring: { projectId?: string; startDate?: string; endDate?: string };
  }>("/costs", async (request) => {
    const tenantId = request.tenantId;
    const { projectId, startDate, endDate } = request.query;

    const where: Record<string, unknown> = {};
    if (tenantId) where.tenantId = tenantId;
    if (projectId) where.projectId = projectId;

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
      existingModel.costUsd = Number((existingModel.costUsd + cost).toFixed(6));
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
      existingDaily.costUsd = Number((existingDaily.costUsd + cost).toFixed(6));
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
  });

  // POST /pillar-ai/documents/embed — Ingest document content for RAG vector retrieval
  fastify.post<{
    Body: EmbedDocumentInput;
  }>("/documents/embed", async (request, reply) => {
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

    const aiPort = pillarAIConfig.port || 4100;
    const aiUrl = `http://127.0.0.1:${aiPort}/documents/embed`;

    try {
      const response = await fetch(aiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
  });

  // POST /pillar-ai/chat — Conversational AI with project-scoped context
  fastify.post<{
    Body: {
      projectId: string;
      message: string;
      history?: ChatMessage[];
    };
  }>("/chat", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = getUserId(request.user);
    const { projectId, message, history } = request.body || {};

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

    const aiPort = pillarAIConfig.port || 4100;
    const aiUrl = `http://127.0.0.1:${aiPort}/chat`;

    try {
      const response = await fetch(aiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          userId,
          projectId,
          message,
          history,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        return reply.status(response.status).send({
          error: "PillarAI microservice returned an error",
          details: errorText,
        });
      }

      const data = (await response.json()) as AIChatResponse;
      return data;
    } catch (err: unknown) {
      request.log.error(
        { err, projectId, tenantId },
        "Failed to reach PillarAI microservice for chat",
      );
      return reply.internalServerError(
        "Failed to communicate with PillarAI engine",
      );
    }
  });

  // GET /pillar-ai/cards — List intelligence cards
  fastify.get<{
    Querystring: {
      projectId?: string;
      status?: string;
      severity?: string;
      page?: string;
      limit?: string;
    };
  }>("/cards", async (request) => {
    const tenantId = request.tenantId;
    const {
      projectId,
      status,
      severity,
      page = "1",
      limit = "20",
    } = request.query;

    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10)));
    const skip = (pageNum - 1) * limitNum;

    const where: Record<string, unknown> = {};
    if (tenantId) where.tenantId = tenantId;
    if (projectId) where.projectId = projectId;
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
  });

  // GET /pillar-ai/cards/:cardId — Get single card details
  fastify.get<{ Params: { cardId: string } }>(
    "/cards/:cardId",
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
    Params: { cardId: string };
    Body: { status: "approved" | "rejected" };
  }>("/cards/:cardId/review", async (request, reply) => {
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
  });

  // POST /pillar-ai/cards/:cardId/actions/:actionId/execute — HITL Action Execution
  fastify.post<{
    Params: { cardId: string; actionId: string };
  }>("/cards/:cardId/actions/:actionId/execute", async (request, reply) => {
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
  });

  // POST /pillar-ai/analyze — Manually trigger analysis for project
  fastify.post<{
    Body: { projectId: string; eventType?: string };
  }>("/analyze", async (request, reply) => {
    const tenantId = request.tenantId;
    const userId = getUserId(request.user);
    const { projectId, eventType = "TASK_DELAYED" } = request.body;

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
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: true,
      },
    );

    return {
      success: true,
      message: "Analysis job queued successfully",
      jobId: job.id,
      eventId,
    };
  });

  // GET /pillar-ai/runs — Admin endpoint for AI run logs
  fastify.get<{
    Querystring: { projectId?: string; status?: string; limit?: string };
  }>("/runs", async (request) => {
    const tenantId = request.tenantId;
    const { projectId, status, limit = "20" } = request.query;

    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10)));
    const where: Record<string, unknown> = {};
    if (tenantId) where.tenantId = tenantId;
    if (projectId) where.projectId = projectId;
    if (status) where.status = status;

    const runs = await prisma.pillarAIRunLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limitNum,
    });

    return { runs };
  });

  // POST /pillar-ai/stream/ticket — Generate short-lived SSE stream ticket
  fastify.post("/stream/ticket", async (request, reply) => {
    const authHeader = request.headers.authorization;
    if (!authHeader) {
      return reply.unauthorized("Missing authorization header");
    }

    const ticket = randomBytes(32).toString("hex");
    await redis.set(`ticket:pillar-ai:${ticket}`, authHeader, "EX", 30);
    return { ticket };
  });

  // GET /pillar-ai/stream — Real-time Server-Sent Events stream for Intelligence Cards
  fastify.get<{
    Querystring: { ticket?: string };
  }>(
    "/stream",
    {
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
