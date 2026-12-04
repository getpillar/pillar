import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { pillarAIConfig } from "@pillar/config";

const mockAITenantBudget = vi.hoisted(() => ({
  findUnique: vi.fn().mockResolvedValue(null),
  upsert: vi.fn().mockResolvedValue({}),
}));

vi.mock("@pillar/database", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const actualPrisma = actual.prisma as Record<string, unknown>;
  return {
    ...actual,
    prisma: new Proxy(actualPrisma, {
      get(target, prop, receiver) {
        if (prop === "aITenantBudget") {
          return mockAITenantBudget;
        }
        return Reflect.get(target, prop, receiver);
      },
    }),
  };
});
import { redis } from "../common/redis.js";
import {
  checkTenantRateLimit,
  checkTenantBudget,
  recordTenantTokenUsage,
  resetTenantBudget,
  setTenantBudgetForTesting,
  getCurrentMonthKey,
  getTokensRedisKey,
  getSpendRedisKey,
  getResetAtRedisKey,
  DEFAULT_MONTHLY_TOKEN_BUDGET,
  DEFAULT_MONTHLY_SPEND_CAP_USD,
} from "../common/tenant-budget.service.js";
import {
  acquireTenantConcurrency,
  releaseTenantConcurrency,
  clearTenantConcurrencyForTesting,
} from "../common/tenant-concurrency.js";
import { buildApp } from "../server.js";

describe("Per-Tenant Token Budget & Rate Limiting (Phase 1.2)", () => {
  const tenantId = "11111111-1111-1111-1111-111111111111";
  const tenantId2 = "22222222-2222-2222-2222-222222222222";
  const projectId = "33333333-3333-3333-3333-333333333333";

  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeEach(async () => {
    vi.restoreAllMocks();
    mockAITenantBudget.findUnique.mockReset().mockResolvedValue(null);
    mockAITenantBudget.upsert.mockReset().mockResolvedValue({});
    clearTenantConcurrencyForTesting();
    await resetTenantBudget(tenantId);
    await resetTenantBudget(tenantId2);
    app = await buildApp();
  });

  afterEach(async () => {
    if (app) {
      await app.close();
    }
    clearTenantConcurrencyForTesting();
    await resetTenantBudget(tenantId);
    await resetTenantBudget(tenantId2);
  });

  describe("Unit: Per-Tenant Rate Limiting (RPM)", () => {
    it("allows requests under the rate limit (20 req/min)", async () => {
      for (let i = 1; i <= 5; i++) {
        const result = await checkTenantRateLimit(tenantId, 20);
        expect(result.allowed).toBe(true);
        expect(result.count).toBe(i);
      }
    });

    it("rejects requests exceeding the 20 RPM limit", async () => {
      // Simulate 20 requests
      for (let i = 1; i <= 20; i++) {
        const res = await checkTenantRateLimit(tenantId, 20);
        expect(res.allowed).toBe(true);
      }

      // 21st request must be rejected
      const exceeded = await checkTenantRateLimit(tenantId, 20);
      expect(exceeded.allowed).toBe(false);
      expect(exceeded.count).toBe(21);
      expect(exceeded.retryAfterSeconds).toBeGreaterThan(0);
      expect(exceeded.retryAfterSeconds).toBeLessThanOrEqual(60);
    });

    it("maintains isolated rate limit counters across distinct tenants", async () => {
      for (let i = 1; i <= 20; i++) {
        await checkTenantRateLimit(tenantId, 20);
      }

      // tenantId is now throttled
      const res1 = await checkTenantRateLimit(tenantId, 20);
      expect(res1.allowed).toBe(false);

      // tenantId2 must NOT be throttled
      const res2 = await checkTenantRateLimit(tenantId2, 20);
      expect(res2.allowed).toBe(true);
      expect(res2.count).toBe(1);
    });
  });

  describe("Unit: Per-Tenant Monthly Token Budget & Spend Cap", () => {
    it("allows execution when tenant has budget remaining", async () => {
      const budget = await checkTenantBudget(tenantId);
      expect(budget.allowed).toBe(true);
      expect(budget.currentTokens).toBe(0);
      expect(budget.tokenBudget).toBe(DEFAULT_MONTHLY_TOKEN_BUDGET);
      expect(budget.currentSpendUsd).toBe(0);
      expect(budget.spendCapUsd).toBe(DEFAULT_MONTHLY_SPEND_CAP_USD);
    });

    it("rejects execution when monthly token budget is exhausted", async () => {
      // Simulate exhausting token budget
      await setTenantBudgetForTesting(
        tenantId,
        DEFAULT_MONTHLY_TOKEN_BUDGET + 100,
        0,
      );

      const budget = await checkTenantBudget(tenantId);
      expect(budget.allowed).toBe(false);
      expect(budget.reason).toContain("Monthly AI token budget exhausted");
      expect(budget.reason).toContain("1,000,000 tokens");
    });

    it("rejects execution when monthly spend cap is reached", async () => {
      await setTenantBudgetForTesting(
        tenantId,
        0,
        DEFAULT_MONTHLY_SPEND_CAP_USD + 5.0,
      );

      const budget = await checkTenantBudget(tenantId);
      expect(budget.allowed).toBe(false);
      expect(budget.reason).toContain("Monthly AI spend cap reached");
      expect(budget.reason).toContain("$50.00");
    });

    it("atomically increments usage in Redis and records usage", async () => {
      await recordTenantTokenUsage(tenantId, 1500, 0.00225);
      await recordTenantTokenUsage(tenantId, 500, 0.00075);

      const budget = await checkTenantBudget(tenantId);
      expect(budget.allowed).toBe(true);
      expect(budget.currentTokens).toBe(2000);
      expect(budget.currentSpendUsd).toBeCloseTo(0.003, 4);
    });
  });

  describe("Unit: Tenant Concurrency Limiting", () => {
    it("allows up to 5 concurrent requests per tenant and rejects the 6th", async () => {
      const slots: boolean[] = [];

      for (let i = 0; i < 5; i++) {
        slots.push(await acquireTenantConcurrency(tenantId));
      }

      expect(slots.every((s) => s === true)).toBe(true);

      // 6th concurrent request must be rejected
      const sixth = await acquireTenantConcurrency(tenantId);
      expect(sixth).toBe(false);

      // Release one slot
      await releaseTenantConcurrency(tenantId);

      // Now a new slot can be acquired
      const retry = await acquireTenantConcurrency(tenantId);
      expect(retry).toBe(true);

      // Clean up acquired slots
      for (let i = 0; i < 5; i++) {
        await releaseTenantConcurrency(tenantId);
      }
    });

    it("isolates concurrency limits between different tenants", async () => {
      for (let i = 0; i < 5; i++) {
        await acquireTenantConcurrency(tenantId);
      }

      // tenantId is full
      expect(await acquireTenantConcurrency(tenantId)).toBe(false);

      // tenantId2 can still acquire slots
      expect(await acquireTenantConcurrency(tenantId2)).toBe(true);

      // Clean up
      for (let i = 0; i < 5; i++) {
        await releaseTenantConcurrency(tenantId);
      }
      await releaseTenantConcurrency(tenantId2);
    });
  });

  describe("Integration: HTTP POST /chat Rate & Budget Enforcement", () => {
    it("returns HTTP 429 when tenant rate limit is exceeded", async () => {
      // Consume 20 requests in Redis
      for (let i = 0; i < 20; i++) {
        await checkTenantRateLimit(tenantId, 20);
      }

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
          message: "Rate limited message",
        },
      });

      expect(response.statusCode).toBe(429);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Too Many Requests");
      expect(data.message).toContain("maximum 20 chat requests per minute");
      expect(response.headers["retry-after"]).toBeDefined();
    });

    it("returns HTTP 429 when tenant token budget is exhausted", async () => {
      await setTenantBudgetForTesting(
        tenantId,
        DEFAULT_MONTHLY_TOKEN_BUDGET + 500,
        0,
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
          message: "Budget exhausted message",
        },
      });

      expect(response.statusCode).toBe(429);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Too Many Requests");
      expect(data.message).toContain("Monthly AI token budget exhausted");
    });

    it("returns HTTP 429 when tenant concurrency limit is exceeded", async () => {
      // Simulate 5 in-flight concurrent requests for tenantId
      for (let i = 0; i < 5; i++) {
        await acquireTenantConcurrency(tenantId);
      }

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
          message: "Concurrent limit message",
        },
      });

      expect(response.statusCode).toBe(429);
      const data = JSON.parse(response.body);
      expect(data.error).toBe("Too Many Requests");
      expect(data.message).toContain("maximum 5 concurrent requests allowed");

      // Clean up
      for (let i = 0; i < 5; i++) {
        await releaseTenantConcurrency(tenantId);
      }
    });
  });

  describe("SEC-06: PostgreSQL AITenantBudget Override & Redis Reconciliation", () => {
    it("enforces custom DB monthlyTokenBudget and monthlySpendCapUsd even when Redis keys already exist", async () => {
      const originalStatus = redis.status;
      (redis as unknown as { status: string }).status = "ready";
      const monthKey = getCurrentMonthKey();
      const tokensKey = getTokensRedisKey(tenantId, monthKey);
      const spendKey = getSpendRedisKey(tenantId, monthKey);
      const resetAtKey = getResetAtRedisKey(tenantId, monthKey);

      vi.spyOn(redis, "get").mockImplementation(
        async (key: string | Buffer) => {
          const keyStr = String(key);
          if (keyStr === tokensKey) return "60000";
          if (keyStr === spendKey) return "2.000000";
          if (keyStr === resetAtKey) return null;
          return null;
        },
      );
      const setSpy = vi.spyOn(redis, "set").mockResolvedValue("OK");

      mockAITenantBudget.findUnique.mockResolvedValueOnce({
        monthlyTokenBudget: 50_000,
        monthlySpendCapUsd: 10.0,
        currentMonthTokensUsed: 55_000,
        currentMonthSpendUsd: 1.5,
      });

      try {
        const result = await checkTenantBudget(tenantId);
        expect(result.allowed).toBe(false);
        expect(result.tokenBudget).toBe(50_000);
        expect(result.spendCapUsd).toBe(10.0);
        expect(result.currentTokens).toBe(60_000);
        expect(result.reason).toContain("50,000 tokens");
        expect(setSpy).not.toHaveBeenCalledWith(
          tokensKey,
          55_000,
          "EX",
          expect.any(Number),
        );
      } finally {
        (redis as unknown as { status: string }).status = originalStatus;
      }
    });

    it("syncs higher DB usage overrides and authoritative resets back into Redis", async () => {
      const originalStatus = redis.status;
      (redis as unknown as { status: string }).status = "ready";
      const monthKey = getCurrentMonthKey();
      const tokensKey = getTokensRedisKey(tenantId, monthKey);
      const spendKey = getSpendRedisKey(tenantId, monthKey);
      const resetAtKey = getResetAtRedisKey(tenantId, monthKey);
      const oldResetAt = new Date("2026-12-01T00:00:00.000Z");
      const newResetAt = new Date("2026-12-04T00:00:00.000Z");

      // 1. DB usage higher than Redis counter -> syncs higher DB value to Redis
      vi.spyOn(redis, "get").mockImplementation(
        async (key: string | Buffer) => {
          const keyStr = String(key);
          if (keyStr === tokensKey) return "1000";
          if (keyStr === spendKey) return "0.100000";
          if (keyStr === resetAtKey) return oldResetAt.toISOString();
          return null;
        },
      );
      const setSpy = vi.spyOn(redis, "set").mockResolvedValue("OK");

      mockAITenantBudget.findUnique.mockResolvedValueOnce({
        monthlyTokenBudget: 500_000,
        monthlySpendCapUsd: 25.0,
        currentMonthTokensUsed: 120_000,
        currentMonthSpendUsd: 4.5,
        resetAt: oldResetAt,
      });

      try {
        const syncedResult = await checkTenantBudget(tenantId);
        expect(syncedResult.allowed).toBe(true);
        expect(syncedResult.currentTokens).toBe(120_000);
        expect(syncedResult.currentSpendUsd).toBe(4.5);
        expect(syncedResult.tokenBudget).toBe(500_000);
        expect(setSpy).toHaveBeenCalledWith(
          tokensKey,
          120_000,
          "EX",
          expect.any(Number),
        );
        expect(setSpy).toHaveBeenCalledWith(
          spendKey,
          "4.500000",
          "EX",
          expect.any(Number),
        );

        // 2. Authoritative resetAt change in DB -> overwrites stale Redis counter
        setSpy.mockClear();
        mockAITenantBudget.findUnique.mockResolvedValueOnce({
          monthlyTokenBudget: 500_000,
          monthlySpendCapUsd: 25.0,
          currentMonthTokensUsed: 0,
          currentMonthSpendUsd: 0,
          resetAt: newResetAt,
        });

        const resetResult = await checkTenantBudget(tenantId);
        expect(resetResult.allowed).toBe(true);
        expect(resetResult.currentTokens).toBe(0);
        expect(setSpy).toHaveBeenCalledWith(
          tokensKey,
          0,
          "EX",
          expect.any(Number),
        );
        expect(setSpy).toHaveBeenCalledWith(
          resetAtKey,
          newResetAt.toISOString(),
          "EX",
          expect.any(Number),
        );
      } finally {
        (redis as unknown as { status: string }).status = originalStatus;
      }
    });
  });
});
