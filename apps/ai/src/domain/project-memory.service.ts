import { randomUUID } from "node:crypto";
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

  try {
    await redis.hset(redisKey, item.id, JSON.stringify(item));
  } catch (err) {
    logger.warn(
      { err, tenantId, projectId },
      "[ProjectMemory] Redis unavailable, using in-memory store fallback",
    );
  }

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
      "[ProjectMemory] Redis error during fetch, reading from in-memory fallback",
    );
  }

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

  try {
    const result = await redis.hdel(redisKey, memoryId);
    deleted = result > 0;
  } catch (err) {
    logger.warn(
      { err, tenantId, projectId, memoryId },
      "[ProjectMemory] Redis delete failed",
    );
  }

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
