/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import Fastify from "fastify";
import sensible from "@fastify/sensible";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { intelligenceCardRoutes } from "@/modules/pillar-ai/routes/intelligence-cards.routes.js";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => ({
  prisma: {
    project: {
      findFirst: vi.fn(),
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
  },
  Prisma: {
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
  pillarAIQueue: { add: vi.fn() },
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

describe("PillarAI Conversation Persistence Routes Plugin", () => {
  let app: any;

  const mockTenantId = "tenant-conv-101";
  const mockUserId = "user-conv-202";
  const mockProjectId = "11111111-1111-1111-1111-111111111111";
  const mockConvId = "22222222-2222-2222-2222-222222222222";
  const mockNonExistentId = "99999999-9999-9999-9999-999999999999";
  const mockNewConvId = "33333333-3333-3333-3333-333333333333";
  const mockDelConvId = "44444444-4444-4444-4444-444444444444";
  const mockAutoConvId = "55555555-5555-5555-5555-555555555555";
  const mockStreamConvId = "66666666-6666-6666-6666-666666666666";
  const mockStreamErrConvId = "77777777-7777-7777-7777-777777777777";

  beforeEach(async () => {
    vi.clearAllMocks();

    app = Fastify();
    await app.register(sensible);
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.decorateRequest("tenantId", undefined);
    app.decorateRequest("userId", undefined);

    app.addHook("onRequest", async (req: any) => {
      req.tenantId = mockTenantId;
      req.user = { id: mockUserId };
      req.userId = mockUserId;
    });

    vi.mocked(prisma.project.findFirst).mockResolvedValue({
      id: mockProjectId,
      tenantId: mockTenantId,
    } as any);

    await app.register(intelligenceCardRoutes, { prefix: "/pillar-ai" });
    await app.ready();
  });

  describe("GET /pillar-ai/conversations", () => {
    it("returns list of conversations scoped by tenantId and ordered by updatedAt desc", async () => {
      const mockConversations = [
        {
          id: mockConvId,
          tenantId: mockTenantId,
          projectId: mockProjectId,
          userId: mockUserId,
          title: "Foundation Task Delay Analysis",
          createdAt: new Date("2026-09-09T10:00:00Z"),
          updatedAt: new Date("2026-09-09T10:05:00Z"),
          _count: { messages: 4 },
          messages: [],
        },
      ];

      vi.mocked(prisma.aIConversation.findMany).mockResolvedValueOnce(
        mockConversations as any,
      );
      vi.mocked(prisma.aIConversation.count).mockResolvedValueOnce(1);

      const res = await app.inject({
        method: "GET",
        url: `/pillar-ai/conversations?projectId=${mockProjectId}&limit=10`,
      });

      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data).toHaveProperty("conversations");
      expect(data.conversations).toHaveLength(1);
      expect(data.conversations[0].id).toBe(mockConvId);
      expect(data.pagination.total).toBe(1);
      expect(prisma.aIConversation.findMany).toHaveBeenCalledWith({
        where: {
          tenantId: mockTenantId,
          projectId: mockProjectId,
          userId: mockUserId,
        },
        orderBy: { updatedAt: "desc" },
        take: 10,
        skip: 0,
        include: {
          _count: { select: { messages: true } },
          messages: { orderBy: { createdAt: "desc" }, take: 1 },
        },
      });
    });
  });

  describe("GET /pillar-ai/conversations/:conversationId", () => {
    it("returns 404 when conversation does not exist or belongs to another tenant", async () => {
      vi.mocked(prisma.aIConversation.findFirst).mockResolvedValueOnce(null);

      const res = await app.inject({
        method: "GET",
        url: `/pillar-ai/conversations/${mockNonExistentId}`,
      });

      expect(res.statusCode).toBe(404);
      expect(prisma.aIConversation.findFirst).toHaveBeenCalledWith({
        where: { id: mockNonExistentId, tenantId: mockTenantId },
        include: {
          messages: {
            orderBy: { createdAt: "asc" },
          },
        },
      });
    });

    it("returns conversation and its messages ordered by createdAt asc", async () => {
      vi.mocked(prisma.aIConversation.findFirst).mockResolvedValueOnce({
        id: mockConvId,
        tenantId: mockTenantId,
        projectId: mockProjectId,
        title: "Budget Overrun Inquiries",
        createdAt: new Date("2026-09-09T10:00:00Z"),
        updatedAt: new Date("2026-09-09T10:05:00Z"),
        messages: [
          {
            id: "msg-1",
            conversationId: mockConvId,
            tenantId: mockTenantId,
            role: "user",
            content: "What is the cost variance?",
            createdAt: new Date("2026-09-09T10:00:00Z"),
          },
          {
            id: "msg-2",
            conversationId: mockConvId,
            tenantId: mockTenantId,
            role: "assistant",
            content: "The CPI is currently 0.92.",
            createdAt: new Date("2026-09-09T10:00:02Z"),
          },
        ],
      } as any);

      const res = await app.inject({
        method: "GET",
        url: `/pillar-ai/conversations/${mockConvId}`,
      });

      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data.id).toBe(mockConvId);
      expect(data.messages).toHaveLength(2);
      expect(data.messages[0].role).toBe("user");
      expect(data.messages[1].role).toBe("assistant");
    });
  });

  describe("POST /pillar-ai/conversations", () => {
    it("creates a new conversation with 201 Created and tenantId scoping", async () => {
      vi.mocked(prisma.aIConversation.create).mockResolvedValueOnce({
        id: mockNewConvId,
        tenantId: mockTenantId,
        userId: mockUserId,
        projectId: mockProjectId,
        title: "New Custom Session",
        createdAt: new Date(),
        updatedAt: new Date(),
      } as any);

      const res = await app.inject({
        method: "POST",
        url: "/pillar-ai/conversations",
        payload: {
          projectId: mockProjectId,
          title: "New Custom Session",
        },
      });

      expect(res.statusCode).toBe(201);
      const data = res.json();
      expect(data.id).toBe(mockNewConvId);
      expect(prisma.aIConversation.create).toHaveBeenCalledWith({
        data: {
          tenantId: mockTenantId,
          userId: mockUserId,
          projectId: mockProjectId,
          title: "New Custom Session",
        },
      });
    });
  });

  describe("DELETE /pillar-ai/conversations/:conversationId", () => {
    it("returns 404 when conversation to delete is not found for tenant", async () => {
      vi.mocked(prisma.aIConversation.findFirst).mockResolvedValueOnce(null);

      const res = await app.inject({
        method: "DELETE",
        url: `/pillar-ai/conversations/${mockNonExistentId}`,
      });

      expect(res.statusCode).toBe(404);
    });

    it("deletes messages and conversation cascade safely within tenant boundary", async () => {
      vi.mocked(prisma.aIConversation.findFirst).mockResolvedValueOnce({
        id: mockDelConvId,
        tenantId: mockTenantId,
      } as any);
      vi.mocked(prisma.aIMessage.deleteMany).mockResolvedValueOnce({
        count: 5,
      } as any);
      vi.mocked(prisma.aIConversation.delete).mockResolvedValueOnce({
        id: mockDelConvId,
      } as any);

      const res = await app.inject({
        method: "DELETE",
        url: `/pillar-ai/conversations/${mockDelConvId}`,
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        success: true,
        conversationId: mockDelConvId,
      });
      expect(prisma.aIMessage.deleteMany).toHaveBeenCalledWith({
        where: { conversationId: mockDelConvId, tenantId: mockTenantId },
      });
      expect(prisma.aIConversation.delete).toHaveBeenCalledWith({
        where: { id: mockDelConvId },
      });
    });
  });

  describe("POST /pillar-ai/chat conversation persistence", () => {
    it("auto-creates conversation, persists user message and assistant response", async () => {
      // Mock global fetch to PillarAI microservice
      const originalFetch = globalThis.fetch;
      globalThis.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          response: "Foundation schedule analysis complete. 3 tasks delayed.",
          usage: {
            inputTokens: 250,
            outputTokens: 60,
            estimatedCostUsd: 0.0004,
          },
          timestamp: new Date().toISOString(),
          runId: "run-ai-101",
        }),
      });

      try {
        vi.mocked(prisma.aIConversation.create).mockResolvedValueOnce({
          id: mockAutoConvId,
          tenantId: mockTenantId,
          projectId: mockProjectId,
          userId: mockUserId,
          title: "Analyze CPM schedule on concrete pour...",
          createdAt: new Date(),
          updatedAt: new Date(),
        } as any);

        vi.mocked(prisma.aIMessage.create)
          .mockResolvedValueOnce({
            id: "msg-user-1",
            conversationId: mockAutoConvId,
            tenantId: mockTenantId,
            role: "user",
            content: "Analyze CPM schedule on concrete pour",
            status: "complete",
          } as any)
          .mockResolvedValueOnce({
            id: "msg-asst-2",
            conversationId: mockAutoConvId,
            tenantId: mockTenantId,
            role: "assistant",
            content: "Foundation schedule analysis complete. 3 tasks delayed.",
            status: "complete",
          } as any);

        vi.mocked(prisma.aIMessage.findMany).mockResolvedValueOnce([]);
        vi.mocked(prisma.aIConversation.update).mockResolvedValueOnce(
          {} as any,
        );

        const res = await app.inject({
          method: "POST",
          url: "/pillar-ai/chat",
          payload: {
            projectId: mockProjectId,
            message: "Analyze CPM schedule on concrete pour",
          },
        });

        expect(res.statusCode).toBe(200);
        const body = res.json();
        expect(body.conversationId).toBe(mockAutoConvId);
        expect(body.messageId).toBe("msg-asst-2");
        expect(body.response).toContain(
          "Foundation schedule analysis complete",
        );

        // Verify conversation was created with auto-title
        expect(prisma.aIConversation.create).toHaveBeenCalledWith({
          data: {
            tenantId: mockTenantId,
            projectId: mockProjectId,
            userId: mockUserId,
            title: "Analyze CPM schedule on concrete pour",
          },
        });

        // Verify user message was persisted
        expect(prisma.aIMessage.create).toHaveBeenCalledWith({
          data: {
            conversationId: mockAutoConvId,
            tenantId: mockTenantId,
            role: "user",
            content: "Analyze CPM schedule on concrete pour",
          },
        });

        // Verify assistant message was persisted
        expect(prisma.aIMessage.create).toHaveBeenCalledWith({
          data: {
            conversationId: mockAutoConvId,
            tenantId: mockTenantId,
            role: "assistant",
            content: "Foundation schedule analysis complete. 3 tasks delayed.",
            inputTokens: 250,
            outputTokens: 60,
            estimatedCostUsd: 0.0004,
            durationMs: expect.any(Number),
            runId: "run-ai-101",
          },
        });

        // Verify conversation updatedAt was refreshed
        expect(prisma.aIConversation.update).toHaveBeenCalledWith({
          where: { id: mockAutoConvId },
          data: { updatedAt: expect.any(Date) },
        });
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it("streams response via SSE when stream: true, piping tokens and persisting upon completion", async () => {
      const originalFetch = globalThis.fetch;

      const sseChunks = [
        'data: {"type":"token","token":"Critical "}\n\n',
        'data: {"type":"token","token":"path delay "}\n\n',
        'data: {"type":"token","token":"detected."}\n\n',
        `data: ${JSON.stringify({
          type: "done",
          response: "Critical path delay detected.",
          usage: {
            inputTokens: 180,
            outputTokens: 30,
            estimatedCostUsd: 0.0001,
          },
          runId: "run-stream-777",
          durationMs: 450,
          timestamp: new Date().toISOString(),
        })}\n\n`,
        "data: [DONE]\n\n",
      ];

      const encoder = new TextEncoder();
      const mockStream = new ReadableStream({
        start(controller) {
          for (const chunk of sseChunks) {
            controller.enqueue(encoder.encode(chunk));
          }
          controller.close();
        },
      });

      globalThis.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        body: mockStream,
      });

      try {
        vi.mocked(prisma.aIConversation.findFirst).mockResolvedValueOnce({
          id: mockStreamConvId,
          tenantId: mockTenantId,
        } as any);

        vi.mocked(prisma.aIMessage.create)
          .mockResolvedValueOnce({
            id: "msg-user-stream",
            conversationId: mockStreamConvId,
            tenantId: mockTenantId,
            role: "user",
            content: "Check delays",
          } as any)
          .mockResolvedValueOnce({
            id: "msg-asst-stream",
            conversationId: mockStreamConvId,
            tenantId: mockTenantId,
            role: "assistant",
            content: "Critical path delay detected.",
          } as any);

        vi.mocked(prisma.aIMessage.findMany).mockResolvedValueOnce([]);
        vi.mocked(prisma.aIConversation.update).mockResolvedValueOnce(
          {} as any,
        );

        const res = await app.inject({
          method: "POST",
          url: "/pillar-ai/chat",
          payload: {
            projectId: mockProjectId,
            conversationId: mockStreamConvId,
            message: "Check delays",
            stream: true,
          },
        });

        expect(res.statusCode).toBe(200);
        expect(res.headers["content-type"]).toContain("text/event-stream");
        expect(res.body).toContain('data: {"type":"start"');
        expect(res.body).toContain(
          'data: {"type":"token","token":"Critical "}',
        );
        expect(res.body).toContain(
          'data: {"type":"token","token":"path delay "}',
        );
        expect(res.body).toContain(
          'data: {"type":"token","token":"detected."}',
        );
        expect(res.body).toContain('data: {"type":"done"');
        expect(res.body).toContain("data: [DONE]");

        // Verify assistant message was persisted with full accumulated text and token metrics
        expect(prisma.aIMessage.create).toHaveBeenCalledWith({
          data: {
            conversationId: mockStreamConvId,
            tenantId: mockTenantId,
            role: "assistant",
            content: "Critical path delay detected.",
            inputTokens: 180,
            outputTokens: 30,
            estimatedCostUsd: 0.0001,
            durationMs: 450,
            runId: "run-stream-777",
          },
        });

        // Verify conversation was updated
        expect(prisma.aIConversation.update).toHaveBeenCalledWith({
          where: { id: mockStreamConvId },
          data: { updatedAt: expect.any(Date) },
        });
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it("handles microservice errors gracefully during streaming", async () => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 503,
        text: async () => "PillarAI service unavailable",
      });

      try {
        vi.mocked(prisma.aIConversation.findFirst).mockResolvedValueOnce({
          id: mockStreamErrConvId,
          tenantId: mockTenantId,
        } as any);
        vi.mocked(prisma.aIMessage.create).mockResolvedValueOnce({
          id: "msg-user-err",
        } as any);
        vi.mocked(prisma.aIMessage.findMany).mockResolvedValueOnce([]);

        const res = await app.inject({
          method: "POST",
          url: "/pillar-ai/chat",
          payload: {
            projectId: mockProjectId,
            conversationId: mockStreamErrConvId,
            message: "Check delays",
            stream: true,
          },
        });

        expect(res.statusCode).toBe(200);
        expect(res.headers["content-type"]).toContain("text/event-stream");
        expect(res.body).toContain('data: {"type":"error"');
        expect(res.body).toContain(
          "PillarAI microservice returned an error (503)",
        );
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });
});
