import { describe, it, expect, beforeEach, vi } from "vitest";

const { mockPrisma, redisStore } = vi.hoisted(() => {
  const store = new Map<string, Map<string, string>>();
  const mockDb = {
    orgLearningPattern: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  };
  return { mockPrisma: mockDb, redisStore: store };
});

vi.mock("@pillar/database", () => ({
  prisma: mockPrisma,
}));

vi.mock("../common/redis.js", () => {
  return {
    redis: {
      hset: vi.fn(async (key: string, field: string, value: string) => {
        let fields = redisStore.get(key);
        if (!fields) {
          fields = new Map<string, string>();
          redisStore.set(key, fields);
        }
        fields.set(field, value);
        return 1;
      }),
      hgetall: vi.fn(async (key: string) => {
        const fields = redisStore.get(key);
        if (!fields) return {};
        const obj: Record<string, string> = {};
        for (const [f, v] of fields.entries()) {
          obj[f] = v;
        }
        return obj;
      }),
      hdel: vi.fn(async (key: string, field: string) => {
        const fields = redisStore.get(key);
        if (fields && fields.has(field)) {
          fields.delete(field);
          return 1;
        }
        return 0;
      }),
    },
  };
});

import { redis } from "../common/redis.js";
import {
  recordOrgPattern,
  getOrgPatterns,
  deleteOrgPattern,
  formatOrgLearningContext,
  clearOrgLearningFallbackStore,
} from "../domain/org-learning.service.js";
import { analyzeOrgPatternsTool } from "../mastra/tools/analyze-org-patterns.tool.js";

describe("Organization-Level Learning Unit Tests (Dual-Write & Persistence)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
    redisStore.clear();
    clearOrgLearningFallbackStore();
  });

  it("should dual-write to PostgreSQL and Redis cache when recording org pattern", async () => {
    mockPrisma.orgLearningPattern.findUnique.mockResolvedValue(null);
    mockPrisma.orgLearningPattern.upsert.mockResolvedValue({
      id: "pat-1",
      tenantId,
      category: "subcontractor_performance",
      patternKey: "Apex Concrete Delay Pattern",
      insight:
        "Apex Concrete routinely experiences 4-day delays on winter slab pours across commercial sites",
      confidenceScore: 0.85,
      observedCount: 3,
      affectedProjectsCount: 2,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const pattern = await recordOrgPattern({
      tenantId,
      category: "subcontractor_performance",
      patternKey: "Apex Concrete Delay Pattern",
      insight:
        "Apex Concrete routinely experiences 4-day delays on winter slab pours across commercial sites",
      confidenceScore: 0.85,
      observedCount: 3,
      affectedProjectsCount: 2,
    });

    expect(pattern.id).toBeDefined();
    expect(pattern.confidenceScore).toBe(0.85);

    // 1. Verify PostgreSQL persistence with tenantId composite key
    expect(mockPrisma.orgLearningPattern.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId_patternKey: {
            tenantId,
            patternKey: "Apex Concrete Delay Pattern",
          },
        },
        create: expect.objectContaining({
          tenantId,
          category: "subcontractor_performance",
          patternKey: "Apex Concrete Delay Pattern",
        }),
      }),
    );

    // 2. Verify Redis cache write
    const redisKey = `pillar-ai:org-learning:${tenantId}`;
    expect(redis.hset).toHaveBeenCalledWith(
      redisKey,
      pattern.id,
      expect.stringContaining("Apex Concrete Delay Pattern"),
    );
  });

  it("should serve reads from Redis cache without querying PostgreSQL (Cache Hit)", async () => {
    const redisKey = `pillar-ai:org-learning:${tenantId}`;
    const cachedPattern = {
      id: "pat-cached",
      tenantId,
      category: "weather_sensitivity",
      patternKey: "Rain Delay Threshold",
      insight: "Rainfall exceeding 1 inch halts roofing operations",
      confidenceScore: 0.92,
      observedCount: 5,
      affectedProjectsCount: 3,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await redis.hset(redisKey, cachedPattern.id, JSON.stringify(cachedPattern));

    const patterns = await getOrgPatterns(tenantId);

    expect(patterns.length).toBe(1);
    expect(patterns[0]?.patternKey).toBe("Rain Delay Threshold");
    expect(mockPrisma.orgLearningPattern.findMany).not.toHaveBeenCalled();
  });

  it("should hydrate from PostgreSQL and warm Redis cache on cache miss (Cold Start)", async () => {
    const now = new Date();
    mockPrisma.orgLearningPattern.findMany.mockResolvedValue([
      {
        id: "pat-db-1",
        tenantId,
        category: "submittal_delay",
        patternKey: "Structural Steel Review Time",
        insight: "Structural steel submittals average 18 days for review",
        confidenceScore: 0.88,
        observedCount: 6,
        affectedProjectsCount: 4,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const patterns = await getOrgPatterns(tenantId);

    expect(patterns.length).toBe(1);
    expect(patterns[0]?.patternKey).toBe("Structural Steel Review Time");

    // Verified PostgreSQL was queried with tenant scoping
    expect(mockPrisma.orgLearningPattern.findMany).toHaveBeenCalledWith({
      where: {
        tenantId,
      },
      orderBy: { confidenceScore: "desc" },
    });

    // Verified Redis cache was hydrated
    const redisKey = `pillar-ai:org-learning:${tenantId}`;
    expect(redis.hset).toHaveBeenCalledWith(
      redisKey,
      "pat-db-1",
      expect.stringContaining("Structural Steel Review Time"),
    );
  });

  it("should merge with existing pattern and boost confidence when patternKey exists", async () => {
    const now = new Date();
    mockPrisma.orgLearningPattern.findUnique.mockResolvedValue({
      id: "pat-existing",
      tenantId,
      category: "change_order_risk",
      patternKey: "MEP Rough-in Clashes",
      insight: "Initial clash observation",
      confidenceScore: 0.8,
      observedCount: 2,
      affectedProjectsCount: 1,
      createdAt: now,
      updatedAt: now,
    });
    mockPrisma.orgLearningPattern.upsert.mockResolvedValue({} as never);

    const pattern = await recordOrgPattern({
      tenantId,
      category: "change_order_risk",
      patternKey: "MEP Rough-in Clashes",
      insight: "Updated observation from new project phase",
      observedCount: 1,
      affectedProjectsCount: 2,
    });

    expect(pattern.id).toBe("pat-existing");
    // Confidence score boosted from 0.80 to 0.85
    expect(pattern.confidenceScore).toBe(0.85);
    // Observed count accumulated: 2 + 1 = 3
    expect(pattern.observedCount).toBe(3);
    // Affected projects updated: max(1, 2) = 2
    expect(pattern.affectedProjectsCount).toBe(2);
  });

  it("should delete pattern from both PostgreSQL and Redis cache", async () => {
    mockPrisma.orgLearningPattern.deleteMany.mockResolvedValue({ count: 1 });
    const patternId = "pat-to-delete";

    const redisKey = `pillar-ai:org-learning:${tenantId}`;
    await redis.hset(
      redisKey,
      patternId,
      JSON.stringify({ id: patternId, patternKey: "temp" }),
    );

    const deleted = await deleteOrgPattern(tenantId, patternId);

    expect(deleted).toBe(true);
    expect(mockPrisma.orgLearningPattern.deleteMany).toHaveBeenCalledWith({
      where: {
        id: patternId,
        tenantId,
      },
    });
    expect(redis.hdel).toHaveBeenCalledWith(redisKey, patternId);
  });

  it("should format org learning context for prompt injection", async () => {
    const now = new Date();
    mockPrisma.orgLearningPattern.findMany.mockResolvedValue([
      {
        id: "pat-1",
        tenantId,
        category: "weather_sensitivity",
        patternKey: "Winter Concrete Curing",
        insight: "Cold weather adds 48 hours to required slab cure time",
        confidenceScore: 0.9,
        observedCount: 4,
        affectedProjectsCount: 2,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const formatted = await formatOrgLearningContext(tenantId);

    expect(formatted).toContain(
      "=== Tenant Organization Historical Intelligence ===",
    );
    expect(formatted).toContain(
      "[WEATHER_SENSITIVITY] Winter Concrete Curing: Cold weather adds 48 hours",
    );
    expect(formatted).toContain("Confidence: 90%");
    expect(formatted).toContain(
      "==================================================",
    );
  });

  it("should execute analyzeOrgPatternsTool record, get, and delete actions with persistence", async () => {
    mockPrisma.orgLearningPattern.findUnique.mockResolvedValue(null);
    mockPrisma.orgLearningPattern.upsert.mockResolvedValue({} as never);
    mockPrisma.orgLearningPattern.deleteMany.mockResolvedValue({ count: 1 });

    const executeFn = analyzeOrgPatternsTool.execute!;

    // 1. Tool: record action
    const recordRes = (await executeFn(
      {
        tenantId,
        action: "record",
        category: "weather_sensitivity",
        patternKey: "Rain Shutdown Baseline",
        insight:
          "Precipitation >= 1.5 inches causes 24-hour excavation site closures",
        confidenceScore: 0.9,
      },
      {} as never,
    )) as {
      success: boolean;
      patterns: Array<{ id: string; patternKey: string }>;
    };

    expect(recordRes.success).toBe(true);
    expect(recordRes.patterns[0]?.patternKey).toBe("Rain Shutdown Baseline");
    const patternId = recordRes.patterns[0]!.id;

    // 2. Tool: get action
    const getRes = (await executeFn(
      {
        tenantId,
        action: "get",
        category: "weather_sensitivity",
      },
      {} as never,
    )) as {
      success: boolean;
      patterns: Array<{ id: string; patternKey: string }>;
    };

    expect(getRes.success).toBe(true);
    expect(getRes.patterns.some((p) => p.id === patternId)).toBe(true);

    // 3. Tool: delete action
    const delRes = (await executeFn(
      {
        tenantId,
        action: "delete",
        patternId,
      },
      {} as never,
    )) as { success: boolean };

    expect(delRes.success).toBe(true);
    expect(mockPrisma.orgLearningPattern.deleteMany).toHaveBeenCalledWith({
      where: {
        id: patternId,
        tenantId,
      },
    });
  });
});
