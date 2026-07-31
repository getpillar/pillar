import { FastifyPluginAsync } from "fastify";
import { prisma, Prisma } from "@pillar/database";
import { pillarAIQueue } from "@/common/queues.js";
import { randomUUID } from "node:crypto";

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
};
