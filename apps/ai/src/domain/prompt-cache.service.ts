import { redis } from "../common/redis.js";
import { logger } from "../common/logger.js";

export interface CachedChatResponse {
  response: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    estimatedCostUsd?: number;
  };
  modelUsed?: string;
  cachedAt?: string;
}

// 15-minute prompt cache TTL (AI-2)
export const CHAT_CACHE_TTL_SECONDS = 15 * 60;
const CHAT_CACHE_TTL_MS = CHAT_CACHE_TTL_SECONDS * 1000;

// In-memory sliding cache fallback (for Redis network disconnection or test suites)
const inMemoryChatCache = new Map<
  string,
  { data: CachedChatResponse; expiresAt: number }
>();

export function clearPromptCacheForTesting(): void {
  inMemoryChatCache.clear();
}

export function buildPromptCacheKey(
  tenantId: string,
  projectId: string,
  promptHash: string,
): string {
  return `ai:chat:cache:${tenantId}:${projectId}:${promptHash}`;
}

/**
 * Retrieves a cached LLM response for identical prompt inputs within the 15-minute TTL window (AI-2).
 * Multi-tenant safe: Key includes tenantId and projectId.
 */
export async function getCachedChatResponse(
  tenantId: string,
  projectId: string,
  promptHash: string,
): Promise<CachedChatResponse | null> {
  if (!tenantId || !projectId || !promptHash) return null;

  const key = buildPromptCacheKey(tenantId, projectId, promptHash);

  // 1. Try Redis cache
  try {
    if (redis.status === "ready" || redis.status === "connect") {
      const raw = await redis.get(key);
      if (raw) {
        return JSON.parse(raw) as CachedChatResponse;
      }
    }
  } catch (err) {
    logger.warn(
      { err, key },
      "[PromptCache] Error reading chat prompt cache from Redis",
    );
  }

  // 2. Try in-memory fallback
  const memoryEntry = inMemoryChatCache.get(key);
  if (memoryEntry) {
    if (Date.now() < memoryEntry.expiresAt) {
      return memoryEntry.data;
    }
    inMemoryChatCache.delete(key);
  }

  return null;
}

/**
 * Persists an LLM response keyed by promptHash with a 15-minute TTL (AI-2).
 */
export async function setCachedChatResponse(
  tenantId: string,
  projectId: string,
  promptHash: string,
  data: CachedChatResponse,
): Promise<void> {
  if (!tenantId || !projectId || !promptHash || !data.response) return;

  const key = buildPromptCacheKey(tenantId, projectId, promptHash);
  const now = Date.now();

  // 1. Save to in-memory fallback
  inMemoryChatCache.set(key, {
    data,
    expiresAt: now + CHAT_CACHE_TTL_MS,
  });

  // Prune expired in-memory keys if map size grows large
  if (inMemoryChatCache.size > 200) {
    for (const [k, v] of inMemoryChatCache.entries()) {
      if (now >= v.expiresAt) {
        inMemoryChatCache.delete(k);
      }
    }
  }

  // 2. Save to Redis with 15-minute expiration
  try {
    if (redis.status === "ready" || redis.status === "connect") {
      await redis.set(key, JSON.stringify(data), "EX", CHAT_CACHE_TTL_SECONDS);
    }
  } catch (err) {
    logger.warn(
      { err, key },
      "[PromptCache] Error writing chat prompt cache to Redis",
    );
  }
}

/**
 * Invalidates all cached chat prompts for a project when project context or milestones change.
 */
export async function invalidateChatCacheForProject(
  tenantId: string,
  projectId: string,
): Promise<void> {
  if (!tenantId || !projectId) return;

  const prefix = `ai:chat:cache:${tenantId}:${projectId}:`;

  // Clear in-memory entries matching prefix
  for (const key of inMemoryChatCache.keys()) {
    if (key.startsWith(prefix)) {
      inMemoryChatCache.delete(key);
    }
  }

  // Clear in Redis
  try {
    if (redis.status === "ready" || redis.status === "connect") {
      const keys = await redis.keys(`${prefix}*`);
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    }
  } catch (err) {
    logger.warn(
      { err, prefix },
      "[PromptCache] Error invalidating chat prompt cache in Redis",
    );
  }
}
