import { randomUUID } from "node:crypto";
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
  const existingPatterns = await getOrgPatterns(tenantId, category);
  const existing = existingPatterns.find(
    (p) => p.patternKey.toLowerCase() === patternKey.toLowerCase(),
  );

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

  try {
    await redis.hset(redisKey, item.id, JSON.stringify(item));
  } catch (err) {
    logger.warn(
      { err, tenantId },
      "[OrgLearning] Redis unavailable, using in-memory store fallback",
    );
  }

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
      "[OrgLearning] Redis error during fetch, reading from in-memory fallback",
    );
  }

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

  try {
    const result = await redis.hdel(redisKey, patternId);
    deleted = result > 0;
  } catch (err) {
    logger.warn(
      { err, tenantId, patternId },
      "[OrgLearning] Redis delete failed",
    );
  }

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
