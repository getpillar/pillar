import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getCachedChatResponse,
  setCachedChatResponse,
  invalidateChatCacheForProject,
  clearPromptCacheForTesting,
  buildPromptCacheKey,
  CHAT_CACHE_TTL_SECONDS,
} from "../domain/prompt-cache.service.js";
import { redis } from "../common/redis.js";

describe("Prompt-Level Deduplication Cache Service (AI-2)", () => {
  const tenantId = "tenant-ai2-test";
  const projectId = "proj-ai2-test";
  const promptHash = "a1b2c3d4e5f67890";

  beforeEach(() => {
    vi.clearAllMocks();
    clearPromptCacheForTesting();
  });

  it("should return null when no cached response exists (cache miss)", async () => {
    const cached = await getCachedChatResponse(tenantId, projectId, promptHash);
    expect(cached).toBeNull();
  });

  it("should store and retrieve cached response for identical prompt inputs", async () => {
    const mockData = {
      response: "The critical path foundation concrete pour is on schedule.",
      usage: {
        inputTokens: 150,
        outputTokens: 40,
        estimatedCostUsd: 0.000046,
      },
      modelUsed: "google/gemini-2.5-flash",
      cachedAt: new Date().toISOString(),
    };

    await setCachedChatResponse(tenantId, projectId, promptHash, mockData);

    const cached = await getCachedChatResponse(tenantId, projectId, promptHash);
    expect(cached).not.toBeNull();
    expect(cached?.response).toBe(mockData.response);
    expect(cached?.usage?.inputTokens).toBe(150);
    expect(cached?.usage?.outputTokens).toBe(40);
    expect(cached?.modelUsed).toBe("google/gemini-2.5-flash");
  });

  it("should enforce strict multi-tenant isolation (no cross-tenant prompt leakage)", async () => {
    const mockData = {
      response: "Tenant A confidential subcontractor rates.",
      usage: { inputTokens: 100, outputTokens: 20 },
      modelUsed: "google/gemini-2.5-flash",
    };

    // Cached under Tenant A
    await setCachedChatResponse("tenant-A", projectId, promptHash, mockData);

    // Requested under Tenant B with identical promptHash
    const cachedTenantB = await getCachedChatResponse(
      "tenant-B",
      projectId,
      promptHash,
    );

    expect(cachedTenantB).toBeNull();
  });

  it("should enforce strict project isolation within the same tenant", async () => {
    const mockData = {
      response: "Project 1 schedule details.",
      usage: { inputTokens: 80, outputTokens: 30 },
      modelUsed: "google/gemini-2.5-flash",
    };

    await setCachedChatResponse(tenantId, "proj-1", promptHash, mockData);

    const cachedProj2 = await getCachedChatResponse(
      tenantId,
      "proj-2",
      promptHash,
    );

    expect(cachedProj2).toBeNull();
  });

  it("should write to Redis with 15-minute TTL when Redis is connected", async () => {
    const redisStatusSpy = vi
      .spyOn(redis, "status", "get")
      .mockReturnValue("ready");
    const redisSetSpy = vi.spyOn(redis, "set").mockResolvedValue("OK");

    const mockData = {
      response: "Redis distributed cached prompt response.",
      usage: { inputTokens: 50, outputTokens: 25 },
    };

    await setCachedChatResponse(tenantId, projectId, promptHash, mockData);

    const expectedKey = buildPromptCacheKey(tenantId, projectId, promptHash);
    expect(redisSetSpy).toHaveBeenCalledWith(
      expectedKey,
      JSON.stringify(mockData),
      "EX",
      CHAT_CACHE_TTL_SECONDS,
    );

    expect(CHAT_CACHE_TTL_SECONDS).toBe(900); // 15 minutes

    redisStatusSpy.mockRestore();
    redisSetSpy.mockRestore();
  });

  it("should read from Redis when key exists in Redis", async () => {
    const redisStatusSpy = vi
      .spyOn(redis, "status", "get")
      .mockReturnValue("ready");
    const mockData = {
      response: "From Redis cluster edge cache.",
      usage: { inputTokens: 90, outputTokens: 30 },
      modelUsed: "google/gemini-2.5-flash",
    };

    const redisGetSpy = vi
      .spyOn(redis, "get")
      .mockResolvedValue(JSON.stringify(mockData));

    const cached = await getCachedChatResponse(tenantId, projectId, promptHash);

    const expectedKey = buildPromptCacheKey(tenantId, projectId, promptHash);
    expect(redisGetSpy).toHaveBeenCalledWith(expectedKey);
    expect(cached?.response).toBe("From Redis cluster edge cache.");

    redisStatusSpy.mockRestore();
    redisGetSpy.mockRestore();
  });

  it("should invalidate all cached chat prompts for a given project", async () => {
    const mockData1 = { response: "Answer 1" };
    const mockData2 = { response: "Answer 2" };

    await setCachedChatResponse(tenantId, projectId, "hash1", mockData1);
    await setCachedChatResponse(tenantId, projectId, "hash2", mockData2);
    await setCachedChatResponse(tenantId, "other-proj", "hash3", mockData1);

    await invalidateChatCacheForProject(tenantId, projectId);

    const cached1 = await getCachedChatResponse(tenantId, projectId, "hash1");
    const cached2 = await getCachedChatResponse(tenantId, projectId, "hash2");
    const cachedOther = await getCachedChatResponse(
      tenantId,
      "other-proj",
      "hash3",
    );

    expect(cached1).toBeNull();
    expect(cached2).toBeNull();
    expect(cachedOther).not.toBeNull();
  });

  it("should handle Redis errors gracefully without throwing", async () => {
    const redisStatusSpy = vi
      .spyOn(redis, "status", "get")
      .mockReturnValue("ready");
    vi.spyOn(redis, "get").mockRejectedValue(new Error("Redis ECONNRESET"));
    vi.spyOn(redis, "set").mockRejectedValue(new Error("Redis ECONNRESET"));

    // Should not throw on get
    const getResult = await getCachedChatResponse(
      tenantId,
      projectId,
      promptHash,
    );
    expect(getResult).toBeNull();

    // Should not throw on set
    await expect(
      setCachedChatResponse(tenantId, projectId, promptHash, {
        response: "Fallback test",
      }),
    ).resolves.not.toThrow();

    redisStatusSpy.mockRestore();
  });
});
