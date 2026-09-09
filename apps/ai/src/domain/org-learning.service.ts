import { randomUUID } from "node:crypto";
import { prisma } from "@pillar/database";
import { redis } from "../common/redis.js";
import { logger } from "../common/logger.js";

export type OrgPatternCategory =
  | "subcontractor_performance"
  | "weather_sensitivity"
  | "change_order_risk"
  | "submittal_delay"
  | "general_pattern";

export interface OrgPatternItem {
  id: string;
  tenantId: string;
  category: OrgPatternCategory;
  patternKey: string;
  insight: string;
  confidenceScore: number; // 0.0 to 1.0
  observedCount: number;
  affectedProjectsCount: number;
  createdAt: string;
  updatedAt: string;
}

const fallbackOrgStore = new Map<string, Map<string, OrgPatternItem>>();

function getFallbackOrgMap(tenantId: string): Map<string, OrgPatternItem> {
  let tenantMap = fallbackOrgStore.get(tenantId);
  if (!tenantMap) {
    tenantMap = new Map<string, OrgPatternItem>();
    fallbackOrgStore.set(tenantId, tenantMap);
  }
  return tenantMap;
}

/**
 * Resets in-memory fallback store (primarily for unit test isolation).
 */
export function clearOrgLearningFallbackStore(): void {
  fallbackOrgStore.clear();
}

export async function recordOrgPattern(params: {
  tenantId: string;
  category: OrgPatternCategory;
  patternKey: string;
  insight: string;
  confidenceScore?: number;
  observedCount?: number;
  affectedProjectsCount?: number;
}): Promise<OrgPatternItem> {
  const {
    tenantId,
    category,
    patternKey,
    insight,
    confidenceScore = 0.8,
    observedCount = 1,
    affectedProjectsCount = 1,
  } = params;

  const redisKey = `pillar-ai:org-learning:${tenantId}`;
  const nowStr = new Date().toISOString();

  // Check if pattern with same patternKey exists to update or merge
  let existing: OrgPatternItem | undefined;

  // 1. Try checking database first for authoritative existing record
  try {
    const dbRecord = await prisma.orgLearningPattern.findUnique({
      where: {
        tenantId_patternKey: {
          tenantId,
          patternKey,
        },
      },
    });
    if (dbRecord) {
      existing = {
        id: dbRecord.id,
        tenantId: dbRecord.tenantId,
        category: dbRecord.category as OrgPatternCategory,
        patternKey: dbRecord.patternKey,
        insight: dbRecord.insight,
        confidenceScore: dbRecord.confidenceScore,
        observedCount: dbRecord.observedCount,
        affectedProjectsCount: dbRecord.affectedProjectsCount,
        createdAt: dbRecord.createdAt.toISOString(),
        updatedAt: dbRecord.updatedAt.toISOString(),
      };
    }
  } catch (dbErr) {
    logger.warn(
      { err: dbErr, tenantId },
      "[OrgLearning] Database lookup failed, checking cache",
    );
  }

  // 2. Fall back to cache/in-memory if DB did not return an existing pattern
  if (!existing) {
    const existingPatterns = await getOrgPatterns(tenantId, category);
    existing = existingPatterns.find(
      (p) => p.patternKey.toLowerCase() === patternKey.toLowerCase(),
    );
  }

  const item: OrgPatternItem = {
    id: existing ? existing.id : randomUUID(),
    tenantId,
    category,
    patternKey,
    insight,
    confidenceScore: existing
      ? Math.min(1.0, Number((existing.confidenceScore + 0.05).toFixed(2)))
      : Math.min(1.0, Math.max(0.1, confidenceScore)),
    observedCount: existing
      ? existing.observedCount + observedCount
      : observedCount,
    affectedProjectsCount: existing
      ? Math.max(existing.affectedProjectsCount, affectedProjectsCount)
      : affectedProjectsCount,
    createdAt: existing ? existing.createdAt : nowStr,
    updatedAt: nowStr,
  };

  // 1. Primary persistence: PostgreSQL (Source of Truth)
  try {
    await prisma.orgLearningPattern.upsert({
      where: {
        tenantId_patternKey: {
          tenantId: item.tenantId,
          patternKey: item.patternKey,
        },
      },
      create: {
        id: item.id,
        tenantId: item.tenantId,
        category: item.category,
        patternKey: item.patternKey,
        insight: item.insight,
        confidenceScore: item.confidenceScore,
        observedCount: item.observedCount,
        affectedProjectsCount: item.affectedProjectsCount,
        createdAt: new Date(item.createdAt),
        updatedAt: new Date(item.updatedAt),
      },
      update: {
        category: item.category,
        insight: item.insight,
        confidenceScore: item.confidenceScore,
        observedCount: item.observedCount,
        affectedProjectsCount: item.affectedProjectsCount,
        updatedAt: new Date(item.updatedAt),
      },
    });
  } catch (dbErr) {
    logger.warn(
      { err: dbErr, tenantId },
      "[OrgLearning] Database persistence failed, continuing with cache fallback",
    );
  }

  // 2. Cache layer: Redis hash
  try {
    await redis.hset(redisKey, item.id, JSON.stringify(item));
  } catch (err) {
    logger.warn(
      { err, tenantId },
      "[OrgLearning] Redis unavailable, using in-memory store fallback",
    );
  }

  // 3. Transient process fallback
  const fallback = getFallbackOrgMap(tenantId);
  fallback.set(item.id, item);

  return item;
}

export async function getOrgPatterns(
  tenantId: string,
  category?: OrgPatternCategory,
): Promise<OrgPatternItem[]> {
  const redisKey = `pillar-ai:org-learning:${tenantId}`;
  const patterns: OrgPatternItem[] = [];

  // 1. Fast path: Read from Redis cache
  try {
    const rawItems = await redis.hgetall(redisKey);
    if (rawItems && Object.keys(rawItems).length > 0) {
      for (const jsonStr of Object.values(rawItems)) {
        try {
          const parsed = JSON.parse(jsonStr) as OrgPatternItem;
          if (!category || parsed.category === category) {
            patterns.push(parsed);
          }
        } catch {
          // ignore corrupted items
        }
      }
    }
  } catch (err) {
    logger.warn(
      { err, tenantId },
      "[OrgLearning] Redis error during fetch, reading from database",
    );
  }

  // If found in cache, return sorted patterns
  if (patterns.length > 0) {
    return patterns.sort((a, b) => b.confidenceScore - a.confidenceScore);
  }

  // 2. Cache miss or cold start: Read from PostgreSQL (Source of Truth)
  try {
    const dbRecords = await prisma.orgLearningPattern.findMany({
      where: {
        tenantId,
        ...(category ? { category } : {}),
      },
      orderBy: { confidenceScore: "desc" },
    });

    if (dbRecords && dbRecords.length > 0) {
      for (const record of dbRecords) {
        const item: OrgPatternItem = {
          id: record.id,
          tenantId: record.tenantId,
          category: record.category as OrgPatternCategory,
          patternKey: record.patternKey,
          insight: record.insight,
          confidenceScore: record.confidenceScore,
          observedCount: record.observedCount,
          affectedProjectsCount: record.affectedProjectsCount,
          createdAt: record.createdAt.toISOString(),
          updatedAt: record.updatedAt.toISOString(),
        };
        patterns.push(item);
        // Hydrate Redis cache asynchronously
        redis.hset(redisKey, item.id, JSON.stringify(item)).catch(() => {});
      }
    }
  } catch (dbErr) {
    logger.warn(
      { err: dbErr, tenantId },
      "[OrgLearning] Database fetch failed, reading from in-memory fallback",
    );
  }

  // 3. Fallback: Process in-memory store
  if (patterns.length === 0) {
    const fallback = getFallbackOrgMap(tenantId);
    for (const item of fallback.values()) {
      if (!category || item.category === category) {
        patterns.push(item);
      }
    }
  }

  return patterns.sort((a, b) => b.confidenceScore - a.confidenceScore);
}

export async function deleteOrgPattern(
  tenantId: string,
  patternId: string,
): Promise<boolean> {
  const redisKey = `pillar-ai:org-learning:${tenantId}`;
  let deleted = false;

  // 1. Delete from PostgreSQL
  try {
    const dbResult = await prisma.orgLearningPattern.deleteMany({
      where: {
        id: patternId,
        tenantId,
      },
    });
    if (dbResult.count > 0) {
      deleted = true;
    }
  } catch (dbErr) {
    logger.warn(
      { err: dbErr, tenantId, patternId },
      "[OrgLearning] Database delete failed",
    );
  }

  // 2. Delete from Redis
  try {
    const result = await redis.hdel(redisKey, patternId);
    if (result > 0) {
      deleted = true;
    }
  } catch (err) {
    logger.warn(
      { err, tenantId, patternId },
      "[OrgLearning] Redis delete failed",
    );
  }

  // 3. Delete from in-memory fallback
  const fallback = getFallbackOrgMap(tenantId);
  if (fallback.has(patternId)) {
    fallback.delete(patternId);
    deleted = true;
  }

  return deleted;
}

export async function formatOrgLearningContext(
  tenantId: string,
): Promise<string> {
  const patterns = await getOrgPatterns(tenantId);
  if (patterns.length === 0) {
    return "";
  }

  const lines = [
    "=== Tenant Organization Historical Intelligence ===",
    "Cross-project operational patterns observed across tenant portfolio:",
  ];

  for (const item of patterns) {
    lines.push(
      `- [${item.category.toUpperCase()}] ${item.patternKey}: ${item.insight} (Confidence: ${(item.confidenceScore * 100).toFixed(0)}%, Observed: ${item.observedCount}x across ${item.affectedProjectsCount} project(s))`,
    );
  }

  lines.push("==================================================");
  return lines.join("\n");
}
