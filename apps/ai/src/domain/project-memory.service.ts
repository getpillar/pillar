import { randomUUID } from "node:crypto";
import { prisma } from "@pillar/database";
import { redis } from "../common/redis.js";
import { logger } from "../common/logger.js";

export type MemoryCategory =
  | "decision"
  | "directive"
  | "risk"
  | "preference"
  | "general";

export interface ProjectMemoryItem {
  id: string;
  tenantId: string;
  projectId: string;
  category: MemoryCategory;
  key: string;
  value: string;
  sourceSessionId?: string;
  createdAt: string;
  updatedAt: string;
}

const fallbackStore = new Map<string, Map<string, ProjectMemoryItem>>();

function getFallbackMap(
  tenantId: string,
  projectId: string,
): Map<string, ProjectMemoryItem> {
  const storeKey = `${tenantId}:${projectId}`;
  let projectMap = fallbackStore.get(storeKey);
  if (!projectMap) {
    projectMap = new Map<string, ProjectMemoryItem>();
    fallbackStore.set(storeKey, projectMap);
  }
  return projectMap;
}

/**
 * Resets in-memory fallback store (primarily for unit test isolation).
 */
export function clearProjectMemoryFallbackStore(): void {
  fallbackStore.clear();
}

export async function saveProjectMemory(params: {
  tenantId: string;
  projectId: string;
  category: MemoryCategory;
  key: string;
  value: string;
  sourceSessionId?: string;
}): Promise<ProjectMemoryItem> {
  const { tenantId, projectId, category, key, value, sourceSessionId } = params;
  const redisKey = `pillar-ai:memory:${tenantId}:${projectId}`;
  const nowStr = new Date().toISOString();

  const item: ProjectMemoryItem = {
    id: randomUUID(),
    tenantId,
    projectId,
    category,
    key,
    value,
    sourceSessionId,
    createdAt: nowStr,
    updatedAt: nowStr,
  };

  // 1. Primary persistence: PostgreSQL (Source of Truth)
  try {
    await prisma.projectMemory.upsert({
      where: { id: item.id },
      create: {
        id: item.id,
        tenantId: item.tenantId,
        projectId: item.projectId,
        category: item.category,
        key: item.key,
        value: item.value,
        sourceSessionId: item.sourceSessionId,
        createdAt: new Date(item.createdAt),
        updatedAt: new Date(item.updatedAt),
      },
      update: {
        category: item.category,
        key: item.key,
        value: item.value,
        sourceSessionId: item.sourceSessionId,
        updatedAt: new Date(item.updatedAt),
      },
    });
  } catch (dbErr) {
    logger.warn(
      { err: dbErr, tenantId, projectId },
      "[ProjectMemory] Database persistence failed, continuing with cache fallback",
    );
  }

  // 2. Cache layer: Redis hash for low-latency retrieval
  try {
    await redis.hset(redisKey, item.id, JSON.stringify(item));
  } catch (err) {
    logger.warn(
      { err, tenantId, projectId },
      "[ProjectMemory] Redis unavailable, using in-memory store fallback",
    );
  }

  // 3. Transient process fallback
  const fallback = getFallbackMap(tenantId, projectId);
  fallback.set(item.id, item);

  return item;
}

export async function getProjectMemories(
  tenantId: string,
  projectId: string,
  category?: MemoryCategory,
): Promise<ProjectMemoryItem[]> {
  const redisKey = `pillar-ai:memory:${tenantId}:${projectId}`;
  const memories: ProjectMemoryItem[] = [];

  // 1. Fast path: Read from Redis cache
  try {
    const rawItems = await redis.hgetall(redisKey);
    if (rawItems && Object.keys(rawItems).length > 0) {
      for (const jsonStr of Object.values(rawItems)) {
        try {
          const parsed = JSON.parse(jsonStr) as ProjectMemoryItem;
          if (!category || parsed.category === category) {
            memories.push(parsed);
          }
        } catch {
          // ignore corrupted items
        }
      }
    }
  } catch (err) {
    logger.warn(
      { err, tenantId, projectId },
      "[ProjectMemory] Redis error during fetch, reading from database",
    );
  }

  // If found in cache, return sorted memories
  if (memories.length > 0) {
    return memories.sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
  }

  // 2. Cache miss or cold start: Read from PostgreSQL (Source of Truth)
  try {
    const dbRecords = await prisma.projectMemory.findMany({
      where: {
        tenantId,
        projectId,
        ...(category ? { category } : {}),
      },
      orderBy: { updatedAt: "desc" },
    });

    if (dbRecords && dbRecords.length > 0) {
      for (const record of dbRecords) {
        const item: ProjectMemoryItem = {
          id: record.id,
          tenantId: record.tenantId,
          projectId: record.projectId,
          category: record.category as MemoryCategory,
          key: record.key,
          value: record.value,
          sourceSessionId: record.sourceSessionId ?? undefined,
          createdAt: record.createdAt.toISOString(),
          updatedAt: record.updatedAt.toISOString(),
        };
        memories.push(item);
        // Hydrate Redis cache asynchronously
        redis.hset(redisKey, item.id, JSON.stringify(item)).catch(() => {});
      }
    }
  } catch (dbErr) {
    logger.warn(
      { err: dbErr, tenantId, projectId },
      "[ProjectMemory] Database fetch failed, reading from in-memory fallback",
    );
  }

  // 3. Fallback: Process in-memory store
  if (memories.length === 0) {
    const fallback = getFallbackMap(tenantId, projectId);
    for (const item of fallback.values()) {
      if (!category || item.category === category) {
        memories.push(item);
      }
    }
  }

  return memories.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
}

export async function deleteProjectMemory(
  tenantId: string,
  projectId: string,
  memoryId: string,
): Promise<boolean> {
  const redisKey = `pillar-ai:memory:${tenantId}:${projectId}`;
  let deleted = false;

  // 1. Delete from PostgreSQL
  try {
    const dbResult = await prisma.projectMemory.deleteMany({
      where: {
        id: memoryId,
        tenantId,
        projectId,
      },
    });
    if (dbResult.count > 0) {
      deleted = true;
    }
  } catch (dbErr) {
    logger.warn(
      { err: dbErr, tenantId, projectId, memoryId },
      "[ProjectMemory] Database delete failed",
    );
  }

  // 2. Delete from Redis
  try {
    const result = await redis.hdel(redisKey, memoryId);
    if (result > 0) {
      deleted = true;
    }
  } catch (err) {
    logger.warn(
      { err, tenantId, projectId, memoryId },
      "[ProjectMemory] Redis delete failed",
    );
  }

  // 3. Delete from in-memory fallback
  const fallback = getFallbackMap(tenantId, projectId);
  if (fallback.has(memoryId)) {
    fallback.delete(memoryId);
    deleted = true;
  }

  return deleted;
}

export async function formatProjectMemoryContext(
  tenantId: string,
  projectId: string,
): Promise<string> {
  const memories = await getProjectMemories(tenantId, projectId);
  if (memories.length === 0) {
    return "";
  }

  const lines = [
    "=== Cross-Session Project Memory Context ===",
    "The following historical decisions, site directives, and preferences were recorded in past sessions:",
  ];

  for (const item of memories) {
    lines.push(
      `- [${item.category.toUpperCase()}] ${item.key}: ${item.value} (Recorded: ${item.createdAt.split("T")[0]})`,
    );
  }

  lines.push("=============================================");
  return lines.join("\n");
}
