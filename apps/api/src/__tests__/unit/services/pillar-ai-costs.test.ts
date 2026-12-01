/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import sensible from "@fastify/sensible";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { errorHandler } from "@/plugins/error.plugin.js";
import { intelligenceCardRoutes } from "@/modules/pillar-ai/routes/intelligence-cards.routes.js";
import { prisma, Prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
    },
    intelligenceCard: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
    },
    aIConversation: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    aIMessage: {
      findMany: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
    domainEventOutbox: {
      create: vi.fn(),
    },
    pillarAIRunLog: {
      findMany: vi.fn(),
    },
    financialLedgerRecord: {
      create: vi.fn(),
    },
    $transaction: vi.fn((callback) => callback(prisma)),
  },
  Prisma: {
    PrismaClientKnownRequestError: class PrismaClientKnownRequestError extends Error {
      code: string;
      constructor(message: string, { code }: { code: string }) {
        super(message);
        this.code = code;
      }
    },
    Decimal: class Decimal {
      val: number;
      constructor(v: number) {
        this.val = v;
      }
      toNumber() {
        return this.val;
      }
      toString() {
        return String(this.val);
      }
      valueOf() {
        return this.val;
      }
    },
  },
}));

vi.mock("@/common/queues.js", () => ({
  pillarAIQueue: {
    add: vi.fn().mockResolvedValue({ id: "job-mock-123" }),
  },
}));

vi.mock("@/common/redis.js", () => ({
  redis: {
    set: vi.fn(),
    get: vi.fn(),
    del: vi.fn(),
  },
  createRedisConnection: vi.fn().mockReturnValue({
    duplicate: vi.fn().mockReturnValue({
      connect: vi.fn(),
      subscribe: vi.fn(),
      unsubscribe: vi.fn(),
      quit: vi.fn(),
      on: vi.fn(),
    }),
  }),
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn(),
    set: vi.fn(),
  },
}));

vi.mock("@/plugins/entitlement.plugin.js", () => ({
  requireEntitlement: () => async () => {},
  entitlementPlugin: async () => {},
}));

describe("PillarAI Cost Aggregation Route (GET /pillar-ai/costs)", () => {
  let app: FastifyInstance;
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const projectId = "33333333-3333-3333-3333-333333333333";

  beforeEach(async () => {
    vi.clearAllMocks();

    app = Fastify();
    await app.register(sensible);
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    await app.register(errorHandler);

    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);
    app.addHook("onRequest", async (req: any) => {
      req.tenantId = tenantId;
      req.user = { id: userId };
      req.userId = userId;
    });

    await app.register(intelligenceCardRoutes, { prefix: "/pillar-ai" });
    await app.ready();
  });

  it("aggregates total costs, tokens, success rate, average duration, model breakdown, and daily totals from production handler", async () => {
    vi.mocked(prisma.pillarAIRunLog.findMany).mockResolvedValueOnce([
      {
        id: "run-1",
        status: "success",
        durationMs: 1200,
        modelUsed: "openai/gpt-4o",
        inputTokens: 500,
        outputTokens: 200,
        estimatedCostUsd: new Prisma.Decimal(0.0035) as any,
        createdAt: new Date("2026-08-01T10:00:00Z"),
      } as any,
      {
        id: "run-2",
        status: "success",
        durationMs: 800,
        modelUsed: "openai/gpt-4o",
        inputTokens: 300,
        outputTokens: 150,
        estimatedCostUsd: 0.002 as any,
        createdAt: new Date("2026-08-01T14:00:00Z"),
      } as any,
      {
        id: "run-3",
        status: "failed",
        durationMs: 400,
        modelUsed: "anthropic/claude-3-5-sonnet",
        inputTokens: 100,
        outputTokens: 0,
        estimatedCostUsd: 0.0005 as any,
        createdAt: new Date("2026-08-02T09:00:00Z"),
      } as any,
      {
        id: "run-4",
        status: "success",
        durationMs: null,
        modelUsed: null,
        inputTokens: null,
        outputTokens: null,
        estimatedCostUsd: null,
        createdAt: new Date("2026-08-02T12:00:00Z"),
      } as any,
    ]);

    const res = await app.inject({
      method: "GET",
      url: "/pillar-ai/costs",
    });

    expect(res.statusCode).toBe(200);
    expect(prisma.pillarAIRunLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId },
        orderBy: { createdAt: "asc" },
      }),
    );

    const body = res.json();
    expect(body.totalRuns).toBe(4);
    expect(body.totalCostUsd).toBe(0.006);
    expect(body.totalInputTokens).toBe(900);
    expect(body.totalOutputTokens).toBe(350);
    expect(body.successRate).toBe(75);
    expect(body.avgDurationMs).toBe(600);

    // Sorted descending by costUsd
    expect(body.breakdownByModel).toEqual([
      {
        model: "openai/gpt-4o",
        costUsd: 0.0055,
        runs: 2,
        inputTokens: 800,
        outputTokens: 350,
      },
      {
        model: "anthropic/claude-3-5-sonnet",
        costUsd: 0.0005,
        runs: 1,
        inputTokens: 100,
        outputTokens: 0,
      },
      {
        model: "unknown",
        costUsd: 0,
        runs: 1,
        inputTokens: 0,
        outputTokens: 0,
      },
    ]);

    // Sorted ascending chronologically by date
    expect(body.dailyCosts).toEqual([
      {
        date: "2026-08-01",
        costUsd: 0.0055,
        runs: 2,
        inputTokens: 800,
        outputTokens: 350,
      },
      {
        date: "2026-08-02",
        costUsd: 0.0005,
        runs: 2,
        inputTokens: 100,
        outputTokens: 0,
      },
    ]);
  });

  it("forwards tenantId, projectId, and date range filters to Prisma query", async () => {
    vi.mocked(prisma.pillarAIRunLog.findMany).mockResolvedValueOnce([]);

    const res = await app.inject({
      method: "GET",
      url: `/pillar-ai/costs?projectId=${projectId}&startDate=2026-08-01&endDate=2026-08-31`,
    });

    expect(res.statusCode).toBe(200);
    expect(prisma.pillarAIRunLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId,
          projectId,
          createdAt: {
            gte: new Date("2026-08-01"),
            lte: new Date("2026-08-31"),
          },
        },
      }),
    );
  });

  it("returns default zeroed metrics and 100% success rate when no runs exist", async () => {
    vi.mocked(prisma.pillarAIRunLog.findMany).mockResolvedValueOnce([]);

    const res = await app.inject({
      method: "GET",
      url: "/pillar-ai/costs",
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      totalCostUsd: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      totalRuns: 0,
      successRate: 100,
      avgDurationMs: 0,
      breakdownByModel: [],
      dailyCosts: [],
    });
  });

  it("rejects malformed projectId query parameter with 400 VALIDATION_ERROR", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/pillar-ai/costs?projectId=invalid-uuid",
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
    expect(prisma.pillarAIRunLog.findMany).not.toHaveBeenCalled();
  });
});
