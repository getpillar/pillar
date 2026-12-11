import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  OtlpTraceExporter,
  PrometheusCounter,
  PrometheusGauge,
  PrometheusHistogram,
  authorizeMetricsRequest,
  createServiceMetrics,
  extractBullmqTraceMetadata,
  formatTraceparent,
  injectBullmqTraceMetadata,
  injectTraceHeaders,
  parseTraceparent,
  resolveTraceContextFromHeaders,
  startWorkerHealthServer,
  traceAsync,
  traceContext,
} from "@pillar/config";

const { mockRedis, mockPrisma } = vi.hoisted(() => ({
  mockRedis: {
    status: "ready",
    ping: vi.fn().mockResolvedValue("PONG"),
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue("OK"),
    del: vi.fn().mockResolvedValue(1),
    publish: vi.fn().mockResolvedValue(1),
    subscribe: vi.fn().mockResolvedValue(1),
    on: vi.fn(),
    off: vi.fn(),
    quit: vi.fn().mockResolvedValue("OK"),
    disconnect: vi.fn(),
    duplicate: vi.fn(),
  },
  mockPrisma: {
    $queryRaw: vi.fn().mockResolvedValue([{ "?column?": 1 }]),
    $disconnect: vi.fn().mockResolvedValue(undefined),
  },
}));

mockRedis.duplicate.mockReturnValue(mockRedis);

vi.mock("bullmq", () => ({
  Queue: vi.fn(function () {
    return {
      add: vi.fn().mockResolvedValue({ id: "mock-job" }),
      getJobCounts: vi.fn().mockResolvedValue({
        waiting: 3,
        active: 1,
        failed: 0,
        delayed: 2,
        completed: 42,
      }),
      close: vi.fn().mockResolvedValue(undefined),
    };
  }),
  Worker: vi.fn(function () {
    return {
      on: vi.fn(),
      close: vi.fn().mockResolvedValue(undefined),
    };
  }),
}));

vi.mock("@/common/redis.js", () => ({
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

import { buildApp } from "@/app.js";

describe("OBS-01: OTLP Tracing, Prometheus Metrics & End-to-End Trace Correlation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRedis.status = "ready";
    mockRedis.ping.mockResolvedValue("PONG");
  });

  describe("W3C Traceparent & BullMQ Context Propagation", () => {
    it("extracts and links traceparent/reqId across HTTP headers, nested spans, and BullMQ jobs", async () => {
      const parentTraceId = "4bf92f3577b34da6a3ce929d0e0e4736";
      const browserSpanId = "00f067aa0ba902b7";
      const incomingHeader = formatTraceparent(parentTraceId, browserSpanId);

      const resolved = resolveTraceContextFromHeaders(
        {
          traceparent: incomingHeader,
          "x-request-id": "web-req-99",
        },
        "fallback-id",
      );

      expect(resolved.traceId).toBe(parentTraceId);
      expect(resolved.parentSpanId).toBe(browserSpanId);
      expect(resolved.reqId).toBe("web-req-99");
      expect(resolved.sampled).toBe(true);

      await traceAsync(
        {
          name: "api.request",
          kind: "SERVER",
          traceparent: incomingHeader,
          reqId: resolved.reqId,
        },
        async (apiSpan) => {
          expect(apiSpan.traceId).toBe(parentTraceId);
          expect(apiSpan.parentSpanId).toBe(browserSpanId);

          const outboundHeaders = injectTraceHeaders({
            "Content-Type": "application/json",
          });
          const parsedOutbound = parseTraceparent(outboundHeaders.traceparent);
          expect(parsedOutbound?.traceId).toBe(parentTraceId);
          expect(parsedOutbound?.parentSpanId).toBe(apiSpan.spanId);
          expect(outboundHeaders["x-request-id"]).toBe("web-req-99");

          const jobPayload = injectBullmqTraceMetadata({
            tenantId: "tenant-1",
            eventId: "evt-1",
          });
          const extracted = extractBullmqTraceMetadata(jobPayload);
          expect(extracted?.reqId).toBe("web-req-99");
          expect(parseTraceparent(extracted?.traceparent)?.traceId).toBe(
            parentTraceId,
          );
          expect(parseTraceparent(extracted?.traceparent)?.parentSpanId).toBe(
            apiSpan.spanId,
          );
        },
      );
    });

    it("rejects all-zero or malformed traceparent headers per W3C spec", () => {
      expect(
        parseTraceparent(
          "00-00000000000000000000000000000000-00f067aa0ba902b7-01",
        ),
      ).toBeNull();
      expect(
        parseTraceparent(
          "00-4bf92f3577b34da6a3ce929d0e0e4736-0000000000000000-01",
        ),
      ).toBeNull();
      expect(
        parseTraceparent(
          "ff-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
        ),
      ).toBeNull();
    });
  });

  describe("OtlpTraceExporter Batching & Payload Format", () => {
    it("serializes completed spans to OTLP/HTTP JSON and ships to collector", async () => {
      const fetchSpy = vi
        .fn()
        .mockResolvedValue(new Response(null, { status: 200 }));
      const exporter = new OtlpTraceExporter({
        endpoint: "http://otel-collector:4318/",
        headers: { Authorization: "Bearer collector-tok" },
        serviceName: "pillar-api",
        environment: "production",
        maxBatchSize: 10,
        fetchImpl: fetchSpy as unknown as typeof fetch,
      });

      exporter.recordSpan({
        traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
        spanId: "00f067aa0ba902b7",
        parentSpanId: "1111222233334444",
        reqId: "req-1",
        name: "GET /api/v1/projects",
        kind: "SERVER",
        startTime: 1000,
        startHrTimeNs: 1_000_000n,
        endTime: 1050,
        endHrTimeNs: 51_000_000n,
        durationMs: 50,
        status: "OK",
        sampled: true,
        attributes: { "http.status_code": 200, "pillar.tenant_id": "t-1" },
      });

      expect(exporter.getPendingCount()).toBe(1);
      await exporter.shutdown();
      expect(exporter.getPendingCount()).toBe(0);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const [url, init] = fetchSpy.mock.calls[0]!;
      expect(url).toBe("http://otel-collector:4318/v1/traces");
      expect(init.method).toBe("POST");
      expect(init.headers.Authorization).toBe("Bearer collector-tok");

      const body = JSON.parse(init.body as string) as {
        resourceSpans: Array<{
          resource: {
            attributes: Array<{ key: string; value: Record<string, unknown> }>;
          };
          scopeSpans: Array<{
            spans: Array<{ name: string; traceId: string; kind: number }>;
          }>;
        }>;
      };
      expect(body.resourceSpans[0]!.scopeSpans[0]!.spans[0]!.name).toBe(
        "GET /api/v1/projects",
      );
      expect(body.resourceSpans[0]!.scopeSpans[0]!.spans[0]!.kind).toBe(2);
    });
  });

  describe("Prometheus Metrics & Worker /metrics Probe", () => {
    it("renders counters, gauges, histograms, and enforces optional bearer auth", async () => {
      const counter = new PrometheusCounter(
        "test_requests_total",
        "Test requests",
      );
      counter.inc({ route: "/projects" }, 2);
      expect(counter.render()).toContain(
        'test_requests_total{route="/projects"} 2',
      );

      const gauge = new PrometheusGauge("test_queue_depth", "Queue depth");
      gauge.set(7, { queue: "notifications" });
      expect(gauge.render()).toContain(
        'test_queue_depth{queue="notifications"} 7',
      );

      const hist = new PrometheusHistogram("test_latency", "Latency", [0.1, 1]);
      hist.observe(0.05, { service: "api" });
      hist.observe(0.5, { service: "api" });
      const renderedHist = hist.render();
      expect(renderedHist).toContain(
        'test_latency_bucket{le="0.1",service="api"} 1',
      );
      expect(renderedHist).toContain(
        'test_latency_bucket{le="1",service="api"} 2',
      );
      expect(renderedHist).toContain(
        'test_latency_bucket{le="+Inf",service="api"} 2',
      );
      expect(renderedHist).toContain('test_latency_count{service="api"} 2');

      expect(authorizeMetricsRequest(undefined, undefined)).toBe(true);
      expect(authorizeMetricsRequest(undefined, "secret-token-1234")).toBe(
        false,
      );
      expect(authorizeMetricsRequest("Bearer wrong", "secret-token-1234")).toBe(
        false,
      );
      expect(
        authorizeMetricsRequest(
          "Bearer secret-token-1234",
          "secret-token-1234",
        ),
      ).toBe(true);

      const workerMetrics = createServiceMetrics("pillar-api-worker");
      workerMetrics.bullmqJobsProcessedTotal.inc({
        service: "pillar-api-worker",
        queue: "system",
        status: "success",
      });

      const handle = await startWorkerHealthServer({
        service: "pillar-api-worker",
        port: 0,
        host: "127.0.0.1",
        checkReadiness: async () => ({ ready: true, status: "ok" }),
        renderMetrics: () => workerMetrics.render(),
        metricsAuthToken: "worker-metrics-secret",
      });

      try {
        const unauthRes = await fetch(
          `http://127.0.0.1:${handle.getPort()}/metrics`,
        );
        expect(unauthRes.status).toBe(401);

        const authRes = await fetch(
          `http://127.0.0.1:${handle.getPort()}/metrics`,
          {
            headers: { Authorization: "Bearer worker-metrics-secret" },
          },
        );
        expect(authRes.status).toBe(200);
        const text = await authRes.text();
        expect(text).toContain("pillar_bullmq_jobs_processed_total");
        expect(text).toContain(
          'process_uptime_seconds{service="pillar-api-worker"}',
        );
      } finally {
        await handle.close();
      }
    });
  });

  describe("API Fastify App /metrics & Traceparent Propagation", () => {
    it("propagates incoming traceparent/x-request-id and exposes Prometheus /metrics", async () => {
      const app = await buildApp();
      try {
        const traceId = "abcdef0123456789abcdef0123456789";
        const spanId = "1234567890abcdef";
        const liveRes = await app.inject({
          method: "GET",
          url: "/health/live",
          headers: {
            traceparent: `00-${traceId}-${spanId}-01`,
            "x-request-id": "browser-req-42",
          },
        });

        expect(liveRes.statusCode).toBe(200);
        expect(liveRes.headers["x-request-id"]).toBe("browser-req-42");
        const respTraceparent = liveRes.headers.traceparent as string;
        const parsed = parseTraceparent(respTraceparent);
        expect(parsed?.traceId).toBe(traceId);
        expect(parsed?.parentSpanId).not.toBe(spanId);

        // Verify traceContext doesn't leak after request completion
        expect(traceContext.getStore()).toBeUndefined();

        const metricsRes = await app.inject({
          method: "GET",
          url: "/metrics",
        });
        expect(metricsRes.statusCode).toBe(200);
        expect(metricsRes.headers["content-type"]).toContain("text/plain");
        expect(metricsRes.body).toContain("pillar_http_requests_total");
        expect(metricsRes.body).toContain(
          "pillar_http_request_duration_seconds",
        );
        expect(metricsRes.body).toContain("pillar_db_pool_configured_limit");
        expect(metricsRes.body).toContain("pillar_bullmq_queue_jobs");
        expect(metricsRes.body).toContain("process_uptime_seconds");
      } finally {
        await app.close();
      }
    });
  });
});
