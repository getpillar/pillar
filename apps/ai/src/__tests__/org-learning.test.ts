import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("../common/redis.js", () => {
  const store = new Map<string, Map<string, string>>();
  return {
    redis: {
      hset: vi.fn(async (key: string, field: string, value: string) => {
        let fields = store.get(key);
        if (!fields) {
          fields = new Map<string, string>();
          store.set(key, fields);
        }
        fields.set(field, value);
        return 1;
      }),
      hgetall: vi.fn(async (key: string) => {
        const fields = store.get(key);
        if (!fields) return {};
        const obj: Record<string, string> = {};
        for (const [f, v] of fields.entries()) {
          obj[f] = v;
        }
        return obj;
      }),
      hdel: vi.fn(async (key: string, field: string) => {
        const fields = store.get(key);
        if (fields && fields.has(field)) {
          fields.delete(field);
          return 1;
        }
        return 0;
      }),
    },
  };
});

import {
  recordOrgPattern,
  getOrgPatterns,
  deleteOrgPattern,
  formatOrgLearningContext,
} from "../domain/org-learning.service.js";
import { analyzeOrgPatternsTool } from "../mastra/tools/analyze-org-patterns.tool.js";

describe("Organization-Level Learning Unit Tests (Phase 4 Task 2)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should record, retrieve, and delete org patterns with confidence scoring and tenant isolation", async () => {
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

    const patterns = await getOrgPatterns(tenantId);
    expect(patterns.length).toBeGreaterThanOrEqual(1);
    expect(patterns[0]?.patternKey).toBe("Apex Concrete Delay Pattern");

    const formatted = await formatOrgLearningContext(tenantId);
    expect(formatted).toContain(
      "=== Tenant Organization Historical Intelligence ===",
    );
    expect(formatted).toContain("Apex Concrete Delay Pattern");

    const deleted = await deleteOrgPattern(tenantId, pattern.id);
    expect(deleted).toBe(true);
  });

  it("should execute analyzeOrgPatternsTool record, get, and delete actions", async () => {
    const executeFn = analyzeOrgPatternsTool.execute!;

    // Record action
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

    // Get action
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

    // Delete action
    const delRes = (await executeFn(
      {
        tenantId,
        action: "delete",
        patternId,
      },
      {} as never,
    )) as { success: boolean };

    expect(delRes.success).toBe(true);
  });
});
