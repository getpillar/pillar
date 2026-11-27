import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { pillarAIConfig } from "@pillar/config";
import { prisma } from "@pillar/database";
import { buildApp } from "../server.js";
import {
  MAX_CHAT_MESSAGE_LENGTH,
  MAX_CHAT_HISTORY_LENGTH,
  MAX_DOCUMENT_CONTENT_LENGTH,
  MAX_NOTES_LENGTH,
} from "../common/validation.schemas.js";
import { llmCircuitBreaker } from "../common/circuit-breaker.js";

describe("Request Body Size Limits & Input Validation (Phase 1.3)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const userId = "22222222-2222-2222-2222-222222222222";
  const projectId = "33333333-3333-3333-3333-333333333333";

  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(prisma, "$queryRaw").mockResolvedValue([{ 1: 1 }]);
    vi.spyOn(prisma.pillarAIRunLog, "create").mockResolvedValue({
      id: "mock_val_log_1",
    } as unknown as Awaited<ReturnType<typeof prisma.pillarAIRunLog.create>>);
    vi.spyOn(prisma.documentEmbedding, "deleteMany").mockResolvedValue({
      count: 0,
    } as unknown as Awaited<
      ReturnType<typeof prisma.documentEmbedding.deleteMany>
    >);
    vi.spyOn(prisma.documentEmbedding, "createMany").mockResolvedValue({
      count: 1,
    } as unknown as Awaited<
      ReturnType<typeof prisma.documentEmbedding.createMany>
    >);
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        embedding: { values: new Array(768).fill(0.01) },
      }),
    } as Response);
    app = await buildApp();
  });

  afterEach(async () => {
    if (app) {
      await app.close();
    }
  });

  describe("POST /chat Input Validation", () => {
    it("rejects request when message is missing", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
        },
        payload: {
          tenantId,
          projectId,
        },
      });

      expect(response.statusCode).toBe(400);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Bad Request");
      expect(data.message).toBe("Validation failed");
      expect(data.details?.message).toBeDefined();
    });

    it("rejects request when message is empty", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
        },
        payload: {
          tenantId,
          projectId,
          message: "",
        },
      });

      expect(response.statusCode).toBe(400);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Bad Request");
      expect(data.details?.message).toContain("message cannot be empty");
    });

    it("rejects request when message exceeds 10,000 characters", async () => {
      const oversizedMessage = "A".repeat(MAX_CHAT_MESSAGE_LENGTH + 1);

      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
        },
        payload: {
          tenantId,
          projectId,
          message: oversizedMessage,
        },
      });

      expect(response.statusCode).toBe(400);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Bad Request");
      expect(data.details?.message?.[0]).toContain(
        "message length must not exceed 10,000 characters",
      );
    });

    it("allows request when message is within 10,000 characters", async () => {
      llmCircuitBreaker.trip("Fast-fail upstream in test");

      const validMessage = "A".repeat(MAX_CHAT_MESSAGE_LENGTH);
      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
        },
        payload: {
          tenantId,
          projectId,
          message: validMessage,
        },
      });

      // Passed validation and reached circuit breaker handler (503), not 400 validation error
      expect(response.statusCode).toBe(503);
      llmCircuitBreaker.reset();
    });

    it("rejects request when history array exceeds 50 messages", async () => {
      const oversizedHistory = Array.from(
        { length: MAX_CHAT_HISTORY_LENGTH + 1 },
        (_, i) => ({
          role: "user" as const,
          content: `Message ${i}`,
        }),
      );

      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
        },
        payload: {
          tenantId,
          projectId,
          message: "Check history limits",
          history: oversizedHistory,
        },
      });

      expect(response.statusCode).toBe(400);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Bad Request");
      expect(data.details?.history?.[0]).toContain(
        "history array cannot exceed 50 messages",
      );
    });

    it("rejects request when a history message contains an invalid role", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
        },
        payload: {
          tenantId,
          projectId,
          message: "Check role validation",
          history: [
            {
              role: "moderator", // Invalid role
              content: "Hello",
            },
          ],
        },
      });

      expect(response.statusCode).toBe(400);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Bad Request");
      expect(data.message).toBe("Validation failed");
    });

    it("rejects request when a history message has empty content", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
        },
        payload: {
          tenantId,
          projectId,
          message: "Check content validation",
          history: [
            {
              role: "user",
              content: "",
            },
          ],
        },
      });

      expect(response.statusCode).toBe(400);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Bad Request");
    });
  });

  describe("POST /documents/embed Input Validation", () => {
    it("rejects document embed request when documentId is missing", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/documents/embed",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
        },
        payload: {
          tenantId,
          documentName: "specs.pdf",
          content: "Valid document text",
        },
      });

      expect(response.statusCode).toBe(400);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Bad Request");
      expect(data.details?.documentId).toBeDefined();
    });

    it("rejects document embed request when documentName is missing", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/documents/embed",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
        },
        payload: {
          tenantId,
          documentId: "doc_123",
          content: "Valid document text",
        },
      });

      expect(response.statusCode).toBe(400);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Bad Request");
      expect(data.details?.documentName).toBeDefined();
    });

    it("rejects document embed request when content is empty", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/documents/embed",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
        },
        payload: {
          tenantId,
          documentId: "doc_123",
          documentName: "specs.pdf",
          content: "",
        },
      });

      expect(response.statusCode).toBe(400);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Bad Request");
      expect(data.details?.content).toContain("content cannot be empty");
    });

    it("rejects document embed request when content exceeds 500KB (512,000 characters)", async () => {
      const oversizedContent = "B".repeat(MAX_DOCUMENT_CONTENT_LENGTH + 1);

      const response = await app.inject({
        method: "POST",
        url: "/documents/embed",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
        },
        payload: {
          tenantId,
          documentId: "doc_oversized",
          documentName: "huge_spec.pdf",
          content: oversizedContent,
        },
      });

      expect(response.statusCode).toBe(400);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Bad Request");
      expect(data.details?.content?.[0]).toContain(
        "content length must not exceed 500KB",
      );
    });
  });

  describe("POST /cards/approve Input Validation", () => {
    it("rejects request when cardId is missing", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/cards/approve",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
        },
        payload: {
          tenantId,
          userId,
          decision: "approve",
        },
      });

      expect(response.statusCode).toBe(400);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Bad Request");
      expect(data.details?.cardId).toBeDefined();
    });

    it("rejects request when decision is invalid", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/cards/approve",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
        },
        payload: {
          tenantId,
          userId,
          cardId: "card_123",
          decision: "maybe", // Invalid decision
        },
      });

      expect(response.statusCode).toBe(400);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Bad Request");
      expect(data.details?.decision?.[0]).toContain(
        "decision must be either 'approve' or 'reject'",
      );
    });

    it("rejects request when notes exceeds 5,000 characters", async () => {
      const oversizedNotes = "C".repeat(MAX_NOTES_LENGTH + 1);

      const response = await app.inject({
        method: "POST",
        url: "/cards/approve",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
        },
        payload: {
          tenantId,
          userId,
          cardId: "card_123",
          decision: "approve",
          notes: oversizedNotes,
        },
      });

      expect(response.statusCode).toBe(400);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Bad Request");
      expect(data.details?.notes?.[0]).toContain(
        "notes cannot exceed 5,000 characters",
      );
    });
  });

  describe("Fastify Payload Size Limiter (bodyLimit: 1MB)", () => {
    it("returns HTTP 413 Payload Too Large when request body exceeds 1MB", async () => {
      // 1MB is 1,048,576 bytes; create a payload string ~1.2MB
      const hugeString = "X".repeat(1_200_000);

      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": tenantId,
          "content-type": "application/json",
        },
        payload: JSON.stringify({
          tenantId,
          projectId,
          message: "Check body limit",
          extra: hugeString,
        }),
      });

      expect(response.statusCode).toBe(413);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Payload Too Large");
      expect(data.message).toContain("1MB");
    });
  });
});
