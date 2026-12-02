/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import sensible from "@fastify/sensible";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { errorHandler } from "@/plugins/error.plugin.js";
import {
  intelligenceCardRoutes,
  buildPillarAIUrl,
} from "@/modules/pillar-ai/routes/intelligence-cards.routes.js";
import { prisma } from "@pillar/database";
import { pillarAIQueue } from "@/common/queues.js";

const { mockAiUrlState } = vi.hoisted(() => ({
  mockAiUrlState: { url: "http://127.0.0.1:4100" },
}));

vi.mock("@pillar/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pillar/config")>();
  return {
    ...actual,
    pillarAIConfig: {
      ...actual.pillarAIConfig,
      get url() {
        return mockAiUrlState.url;
      },
    },
  };
});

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

describe("PillarAI Routes — Zod Schema Validation & Error Handling (P1-10)", () => {
  let app: any;

  const validTenantId = "11111111-1111-1111-1111-111111111111";
  const validUserId = "22222222-2222-2222-2222-222222222222";
  const validProjectId = "33333333-3333-3333-3333-333333333333";
  const validCardId = "44444444-4444-4444-4444-444444444444";
  const validConversationId = "55555555-5555-5555-5555-555555555555";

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
      req.tenantId = validTenantId;
      req.user = { id: validUserId };
      req.userId = validUserId;
    });

    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: validProjectId,
      tenantId: validTenantId,
      name: "Commercial Tower 1",
    } as any);

    await app.register(intelligenceCardRoutes, { prefix: "/pillar-ai" });
    await app.ready();
  });

  // ==========================================
  // POST /pillar-ai/analyze
  // ==========================================
  describe("POST /pillar-ai/analyze", () => {
    it("returns 400 Bad Request on empty object body (no unhandled TypeError crash)", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/pillar-ai/analyze",
        payload: {},
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.code).toBe("VALIDATION_ERROR");
      expect(data.error.details).toHaveProperty("projectId");
    });

    it("returns 400 Bad Request on missing body entirely", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/pillar-ai/analyze",
        headers: { "content-type": "application/json" },
        payload: "",
      });

      expect(res.statusCode).toBe(400);
    });

    it("returns 400 Bad Request when projectId is not a valid UUID", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/pillar-ai/analyze",
        payload: {
          projectId: "invalid-not-a-uuid",
          eventType: "TASK_DELAYED",
        },
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.projectId).toBeDefined();
    });

    it("returns 200 and queues analysis job when payload is valid", async () => {
      vi.mocked(prisma.domainEventOutbox.create).mockResolvedValue({} as any);

      const res = await app.inject({
        method: "POST",
        url: "/pillar-ai/analyze",
        payload: {
          projectId: validProjectId,
          eventType: "TASK_DELAYED",
        },
      });

      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data.success).toBe(true);
      expect(data.message).toBe("Analysis job queued successfully");
      expect(data.jobId).toBe("job-mock-123");
      expect(prisma.domainEventOutbox.create).toHaveBeenCalled();
      expect(pillarAIQueue.add).toHaveBeenCalled();
    });
  });

  // ==========================================
  // POST /pillar-ai/chat
  // ==========================================
  describe("POST /pillar-ai/chat", () => {
    it("returns 400 Bad Request when body is empty", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/pillar-ai/chat",
        payload: {},
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.code).toBe("VALIDATION_ERROR");
      expect(data.error.details).toHaveProperty("projectId");
      expect(data.error.details).toHaveProperty("message");
    });

    it("returns 400 Bad Request when projectId is malformed", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/pillar-ai/chat",
        payload: {
          projectId: "bad-project-uuid",
          message: "What is the schedule status?",
        },
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.projectId).toBeDefined();
    });

    it("returns 400 Bad Request when message is empty string", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/pillar-ai/chat",
        payload: {
          projectId: validProjectId,
          message: "",
        },
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.message).toBeDefined();
    });

    it("returns 400 Bad Request when conversationId is not a valid UUID", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/pillar-ai/chat",
        payload: {
          projectId: validProjectId,
          message: "Analyze risk",
          conversationId: "invalid-conv-uuid",
        },
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.conversationId).toBeDefined();
    });
  });

  // ==========================================
  // PATCH /pillar-ai/cards/:cardId/review
  // ==========================================
  describe("PATCH /pillar-ai/cards/:cardId/review", () => {
    it("returns 400 Bad Request when cardId param is not a UUID", async () => {
      const res = await app.inject({
        method: "PATCH",
        url: "/pillar-ai/cards/not-a-uuid/review",
        payload: {
          status: "approved",
        },
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.code).toBe("VALIDATION_ERROR");
      expect(data.error.details.cardId).toBeDefined();
    });

    it("returns 400 Bad Request when status is not approved or rejected", async () => {
      const res = await app.inject({
        method: "PATCH",
        url: `/pillar-ai/cards/${validCardId}/review`,
        payload: {
          status: "pending_review",
        },
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.code).toBe("VALIDATION_ERROR");
      expect(data.error.details.status).toBeDefined();
    });

    it("returns 400 Bad Request when body is empty", async () => {
      const res = await app.inject({
        method: "PATCH",
        url: `/pillar-ai/cards/${validCardId}/review`,
        payload: {},
      });

      expect(res.statusCode).toBe(400);
    });

    it("returns 200 OK when cardId and status are valid", async () => {
      vi.mocked(prisma.intelligenceCard.findFirst).mockResolvedValueOnce({
        id: validCardId,
        tenantId: validTenantId,
        status: "pending_review",
      } as any);

      vi.mocked(prisma.intelligenceCard.update).mockResolvedValueOnce({
        id: validCardId,
        status: "approved",
        reviewedById: validUserId,
      } as any);

      const res = await app.inject({
        method: "PATCH",
        url: `/pillar-ai/cards/${validCardId}/review`,
        payload: {
          status: "approved",
        },
      });

      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data.status).toBe("approved");
    });
  });

  // ==========================================
  // GET /pillar-ai/cards/:cardId
  // ==========================================
  describe("GET /pillar-ai/cards/:cardId", () => {
    it("returns 400 Bad Request when cardId is malformed", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/pillar-ai/cards/non-uuid-id",
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.code).toBe("VALIDATION_ERROR");
      expect(data.error.details.cardId).toBeDefined();
    });

    it("returns 200 when cardId is valid UUID", async () => {
      vi.mocked(prisma.intelligenceCard.findFirst).mockResolvedValueOnce({
        id: validCardId,
        title: "Delayed HVAC Delivery",
        severity: "high",
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/pillar-ai/cards/${validCardId}`,
      });

      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data.id).toBe(validCardId);
    });
  });

  // ==========================================
  // GET /pillar-ai/cards
  // ==========================================
  describe("GET /pillar-ai/cards", () => {
    it("returns 400 Bad Request when projectId querystring is invalid UUID", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/pillar-ai/cards?projectId=invalid-uuid",
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.projectId).toBeDefined();
    });

    it("returns 400 Bad Request when status querystring is invalid enum", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/pillar-ai/cards?status=non_existent_status",
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.status).toBeDefined();
    });

    it("returns 400 Bad Request when severity querystring is invalid enum", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/pillar-ai/cards?severity=extreme",
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.severity).toBeDefined();
    });

    it("returns 200 OK with paginated cards on valid query", async () => {
      vi.mocked(prisma.intelligenceCard.findMany).mockResolvedValueOnce([]);
      vi.mocked(prisma.intelligenceCard.count).mockResolvedValueOnce(0);

      const res = await app.inject({
        method: "GET",
        url: `/pillar-ai/cards?projectId=${validProjectId}&status=pending_review&severity=high&page=1&limit=20`,
      });

      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data).toHaveProperty("cards");
      expect(data.pagination.page).toBe(1);
    });
  });

  // ==========================================
  // POST /pillar-ai/cards/:cardId/actions/:actionId/execute
  // ==========================================
  describe("POST /pillar-ai/cards/:cardId/actions/:actionId/execute", () => {
    it("returns 400 Bad Request when cardId is malformed", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/pillar-ai/cards/bad-card-uuid/actions/action-1/execute",
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.code).toBe("VALIDATION_ERROR");
      expect(data.error.details.cardId).toBeDefined();
    });
  });

  // ==========================================
  // POST /pillar-ai/documents/embed
  // ==========================================
  describe("POST /pillar-ai/documents/embed", () => {
    it("returns 400 Bad Request when body is empty", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/pillar-ai/documents/embed",
        payload: {},
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details).toHaveProperty("documentId");
      expect(data.error.details).toHaveProperty("documentName");
      expect(data.error.details).toHaveProperty("content");
    });

    it("returns 400 Bad Request when projectId is malformed", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/pillar-ai/documents/embed",
        payload: {
          projectId: "invalid-uuid",
          documentId: "doc-1",
          documentName: "Specs.pdf",
          content: "Lorem ipsum specs content",
        },
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.projectId).toBeDefined();
    });
  });

  // ==========================================
  // GET /pillar-ai/costs
  // ==========================================
  describe("GET /pillar-ai/costs", () => {
    it("returns 400 Bad Request when projectId is malformed", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/pillar-ai/costs?projectId=not-a-valid-uuid",
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.projectId).toBeDefined();
    });

    it("returns 400 Bad Request when startDate is not valid ISO datetime or YYYY-MM-DD", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/pillar-ai/costs?startDate=invalid-date",
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.startDate).toBeDefined();
    });

    it("returns 200 OK when parameters are valid", async () => {
      vi.mocked(prisma.pillarAIRunLog.findMany).mockResolvedValueOnce([]);

      const res = await app.inject({
        method: "GET",
        url: `/pillar-ai/costs?projectId=${validProjectId}&startDate=2026-01-01`,
      });

      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data.totalRuns).toBe(0);
      expect(data.totalCostUsd).toBe(0);
    });
  });

  // ==========================================
  // GET /pillar-ai/runs
  // ==========================================
  describe("GET /pillar-ai/runs", () => {
    it("returns 400 Bad Request when projectId is malformed", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/pillar-ai/runs?projectId=not-a-valid-uuid",
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.projectId).toBeDefined();
    });

    it("returns 200 OK with runs array on valid query", async () => {
      vi.mocked(prisma.pillarAIRunLog.findMany).mockResolvedValueOnce([]);

      const res = await app.inject({
        method: "GET",
        url: `/pillar-ai/runs?projectId=${validProjectId}&limit=10`,
      });

      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data).toHaveProperty("runs");
    });
  });

  // ==========================================
  // GET & POST /pillar-ai/projects/:projectId/health-assessment
  // ==========================================
  describe("Project AI Health Assessment Routes", () => {
    it("returns 400 Bad Request on GET when projectId is malformed", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/pillar-ai/projects/not-a-uuid/health-assessment",
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.projectId).toBeDefined();
    });

    it("returns 400 Bad Request on POST when projectId is malformed", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/pillar-ai/projects/not-a-uuid/health-assessment",
        payload: { forceFresh: true },
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.projectId).toBeDefined();
    });
  });

  // ==========================================
  // GET & DELETE /pillar-ai/conversations/:conversationId
  // ==========================================
  describe("Conversation Param Validation", () => {
    it("returns 400 Bad Request on GET /conversations/:conversationId with invalid UUID", async () => {
      const res = await app.inject({
        method: "GET",
        url: "/pillar-ai/conversations/not-a-valid-uuid",
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.conversationId).toBeDefined();
    });

    it("returns 200 on GET /conversations/:conversationId with valid UUID", async () => {
      vi.mocked(prisma.aIConversation.findFirst).mockResolvedValueOnce({
        id: validConversationId,
        title: "Test Conversation",
        messages: [],
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/pillar-ai/conversations/${validConversationId}`,
      });

      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data.id).toBe(validConversationId);
    });

    it("returns 400 Bad Request on DELETE /conversations/:conversationId with invalid UUID", async () => {
      const res = await app.inject({
        method: "DELETE",
        url: "/pillar-ai/conversations/not-a-valid-uuid",
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.conversationId).toBeDefined();
    });

    it("returns 400 Bad Request on POST /conversations with malformed projectId", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/pillar-ai/conversations",
        payload: {
          projectId: "malformed-project-id",
          title: "New Session",
        },
      });

      expect(res.statusCode).toBe(400);
      const data = res.json();
      expect(data.error.details.projectId).toBeDefined();
    });
  });

  // ==========================================
  // GET /pillar-ai/health (public)
  // ==========================================
  describe("GET /pillar-ai/health", () => {
    it("returns health response without requiring tenant or entitlement", async () => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          service: "pillar-ai",
          circuitBreaker: { state: "CLOSED" },
        }),
      });

      try {
        const res = await app.inject({
          method: "GET",
          url: "/pillar-ai/health",
        });

        expect(res.statusCode).toBe(200);
        const data = res.json();
        expect(data.status).toBe("healthy");
        expect(data.available).toBe(true);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  // ==========================================
  // ARCH-02: Configurable PILLAR_AI_URL Proxy Service Discovery
  // ==========================================
  describe("ARCH-02: Containerized PillarAI Proxy Routing via PILLAR_AI_URL", () => {
    it("proxies all four AI endpoints (/health, /documents/embed, /chat, /health-assessment) to configured pillarAIConfig.url", async () => {
      const originalFetch = globalThis.fetch;
      mockAiUrlState.url = "http://pillar-ai:4100";
      const fetchMock = vi.fn();
      globalThis.fetch = fetchMock as any;

      try {
        expect(buildPillarAIUrl("/health")).toBe(
          "http://pillar-ai:4100/health",
        );
        expect(buildPillarAIUrl("chat")).toBe("http://pillar-ai:4100/chat");

        // 1. GET /pillar-ai/health
        fetchMock.mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            service: "pillar-ai",
            circuitBreaker: { state: "CLOSED" },
          }),
        });
        const healthRes = await app.inject({
          method: "GET",
          url: "/pillar-ai/health",
        });
        expect(healthRes.statusCode).toBe(200);
        expect(fetchMock).toHaveBeenNthCalledWith(
          1,
          "http://pillar-ai:4100/health",
          expect.objectContaining({ method: "GET" }),
        );

        // 2. POST /pillar-ai/documents/embed
        fetchMock.mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            success: true,
            chunksStored: 3,
          }),
        });
        const embedRes = await app.inject({
          method: "POST",
          url: "/pillar-ai/documents/embed",
          payload: {
            projectId: validProjectId,
            documentId: "66666666-6666-6666-6666-666666666666",
            documentName: "structural-spec.pdf",
            content: "Concrete compressive strength 5000 psi",
          },
        });
        expect(embedRes.statusCode).toBe(200);
        expect(fetchMock).toHaveBeenNthCalledWith(
          2,
          "http://pillar-ai:4100/documents/embed",
          expect.objectContaining({ method: "POST" }),
        );

        // 3. POST /pillar-ai/chat
        vi.mocked(prisma.aIConversation.create).mockResolvedValueOnce({
          id: validConversationId,
          tenantId: validTenantId,
          projectId: validProjectId,
          userId: validUserId,
          title: "Schedule risk?",
        } as any);
        vi.mocked(prisma.aIMessage.create).mockResolvedValue({
          id: "msg-1",
        } as any);
        vi.mocked(prisma.aIMessage.findMany).mockResolvedValueOnce([]);
        vi.mocked(prisma.aIConversation.update).mockResolvedValueOnce(
          {} as any,
        );
        fetchMock.mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            response: "No delays detected.",
            model: "gemini-2.5-flash",
          }),
        });
        const chatRes = await app.inject({
          method: "POST",
          url: "/pillar-ai/chat",
          payload: {
            projectId: validProjectId,
            message: "Any critical schedule delays?",
          },
        });
        expect(chatRes.statusCode).toBe(200);
        expect(fetchMock).toHaveBeenNthCalledWith(
          3,
          "http://pillar-ai:4100/chat",
          expect.objectContaining({ method: "POST" }),
        );

        // 4. GET /pillar-ai/projects/:projectId/health-assessment
        fetchMock.mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            projectId: validProjectId,
            overallScore: 88,
            status: "healthy",
          }),
        });
        const assessmentRes = await app.inject({
          method: "GET",
          url: `/pillar-ai/projects/${validProjectId}/health-assessment`,
        });
        expect(assessmentRes.statusCode).toBe(200);
        expect(fetchMock).toHaveBeenNthCalledWith(
          4,
          `http://pillar-ai:4100/projects/${validProjectId}/health-assessment`,
          expect.objectContaining({ method: "POST" }),
        );
      } finally {
        mockAiUrlState.url = "http://127.0.0.1:4100";
        globalThis.fetch = originalFetch;
      }
    });
  });
});
