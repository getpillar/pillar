import { describe, it, expect, vi, beforeEach } from "vitest";
import { parseTraceparent } from "@pillar/config";

const { mockRedis, mockPrisma, mockSentry } = vi.hoisted(() => ({
  mockRedis: {
    status: "ready",
    ping: vi.fn().mockResolvedValue("PONG"),
    set: vi.fn().mockResolvedValue("OK"),
    get: vi.fn().mockResolvedValue(null),
    del: vi.fn().mockResolvedValue(1),
    lpush: vi.fn().mockResolvedValue(1),
    ltrim: vi.fn().mockResolvedValue("OK"),
    publish: vi.fn().mockResolvedValue(1),
    disconnect: vi.fn(),
    on: vi.fn(),
  },
  mockPrisma: {
    $queryRaw: vi.fn().mockResolvedValue([{ "?column?": 1 }]),
    $disconnect: vi.fn().mockResolvedValue(undefined),
  },
  mockSentry: {
    init: vi.fn(),
    captureException: vi.fn(),
    withScope: vi.fn((cb: (scope: Record<string, unknown>) => void) => {
      cb({
        setUser: vi.fn(),
        setTag: vi.fn(),
        setExtra: vi.fn(),
      });
    }),
  },
}));

vi.mock("@sentry/node", () => mockSentry);

vi.mock("bullmq", () => ({
  Queue: vi.fn(function () {
    return {
      add: vi.fn().mockResolvedValue({ id: "mock-job" }),
      getJobCounts: vi.fn().mockResolvedValue({
        waiting: 2,
        active: 1,
        failed: 0,
        delayed: 0,
        completed: 10,
      }),
      close: vi.fn().mockResolvedValue(undefined),
    };
  }),
  Worker: vi.fn(function () {
    return {
      on: vi.fn(),
      close: vi.fn().mockResolvedValue(undefined),
      closing: false,
      isRunning: vi.fn().mockReturnValue(true),
    };
  }),
}));

vi.mock("../common/redis.js", () => ({
  redis: mockRedis,
  createRedisConnection: vi.fn(() => mockRedis),
}));

vi.mock("@pillar/database", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pillar/database")>();
  return {
    ...actual,
    prisma: mockPrisma,
  };
});

import { buildApp } from "../server.js";
import { recordLlmMetrics } from "../common/metrics.js";

describe("OBS-01: PillarAI Sentry, Prometheus /metrics & Trace Correlation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRedis.status = "ready";
    mockRedis.ping.mockResolvedValue("PONG");
    mockPrisma.$queryRaw.mockResolvedValue([{ "?column?": 1 }]);
  });

  it("propagates incoming traceparent/x-request-id and exposes AI/LLM Prometheus metrics", async () => {
    const app = await buildApp();
    try {
      const traceId = "0123456789abcdef0123456789abcdef";
      const parentSpanId = "fedcba9876543210";

      const liveRes = await app.inject({
        method: "GET",
        url: "/health/live",
        headers: {
          traceparent: `00-${traceId}-${parentSpanId}-01`,
          "x-request-id": "api-hop-77",
        },
      });
      expect(liveRes.statusCode).toBe(200);
      expect(liveRes.headers["x-request-id"]).toBe("api-hop-77");
      const parsed = parseTraceparent(liveRes.headers.traceparent as string);
      expect(parsed?.traceId).toBe(traceId);
      expect(parsed?.parentSpanId).not.toBe(parentSpanId);

      recordLlmMetrics({
        model: "google/gemini-2.5-flash",
        status: "success",
        cached: false,
        durationMs: 420,
        inputTokens: 150,
        outputTokens: 60,
        estimatedCostUsd: 0.000585,
      });

      const metricsRes = await app.inject({
        method: "GET",
        url: "/metrics",
      });
      expect(metricsRes.statusCode).toBe(200);
      expect(metricsRes.headers["content-type"]).toContain("text/plain");
      expect(metricsRes.body).toContain("pillar_http_requests_total");
      expect(metricsRes.body).toContain("pillar_ai_circuit_breaker_state");
      expect(metricsRes.body).toContain("pillar_ai_llm_requests_total");
      expect(metricsRes.body).toContain("pillar_ai_llm_duration_seconds");
      expect(metricsRes.body).toContain("pillar_ai_llm_tokens_total");
      expect(metricsRes.body).toContain("pillar_ai_llm_cost_usd_total");
      expect(metricsRes.body).toContain("pillar_bullmq_queue_jobs");
    } finally {
      await app.close();
    }
  });

  it("captures unhandled 500 errors in Sentry with trace and request metadata", async () => {
    const app = await buildApp();
    app.get("/health/boom-test", async () => {
      throw new Error("Simulated AI runtime failure");
    });

    try {
      const res = await app.inject({
        method: "GET",
        url: "/health/boom-test",
        headers: {
          traceparent:
            "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
          "x-request-id": "req-sentry-500",
        },
      });
      expect(res.statusCode).toBe(500);
      expect(mockSentry.withScope).toHaveBeenCalledTimes(1);
      expect(mockSentry.captureException).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });
});
