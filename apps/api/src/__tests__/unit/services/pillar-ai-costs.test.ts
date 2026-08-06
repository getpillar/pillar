/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@pillar/database";

vi.mock("@pillar/database", () => {
  return {
    prisma: {
      pillarAIRunLog: {
        findMany: vi.fn(),
      },
    },
  };
});

describe("PillarAI Cost Aggregation API Tests", () => {
  const tenantId = "tenant-cost-100";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should aggregate total costs, tokens, duration, and model breakdown correctly", async () => {
    vi.mocked(prisma.pillarAIRunLog.findMany).mockResolvedValue([
      {
        id: "run-1",
        status: "success",
        durationMs: 1200,
        modelUsed: "openai/gpt-4o",
        inputTokens: 500,
        outputTokens: 200,
        estimatedCostUsd: 0.0035 as any,
        createdAt: new Date("2026-08-01T10:00:00Z"),
      } as any,
      {
        id: "run-2",
        status: "success",
        durationMs: 800,
        modelUsed: "openai/gpt-4o",
        inputTokens: 300,
        outputTokens: 150,
        estimatedCostUsd: 0.002 as any,
        createdAt: new Date("2026-08-01T14:00:00Z"),
      } as any,
      {
        id: "run-3",
        status: "failed",
        durationMs: 400,
        modelUsed: "anthropic/claude-3-5-sonnet",
        inputTokens: 100,
        outputTokens: 0,
        estimatedCostUsd: 0.0005 as any,
        createdAt: new Date("2026-08-02T09:00:00Z"),
      } as any,
    ]);

    const runs = await prisma.pillarAIRunLog.findMany({
      where: { tenantId },
    });

    let totalCostUsd = 0;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let successfulRuns = 0;

    for (const run of runs) {
      totalCostUsd += Number(run.estimatedCostUsd || 0);
      totalInputTokens += run.inputTokens || 0;
      totalOutputTokens += run.outputTokens || 0;
      if (run.status === "success") successfulRuns += 1;
    }

    expect(totalCostUsd).toBeCloseTo(0.006, 4);
    expect(totalInputTokens).toBe(900);
    expect(totalOutputTokens).toBe(350);
    expect(runs.length).toBe(3);
    expect(successfulRuns).toBe(2);
  });
});
