import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  LLMCircuitBreaker,
  CircuitBreakerOpenError,
  isProviderOutageError,
  llmCircuitBreaker,
} from "../common/circuit-breaker.js";
import { pillarAIConfig } from "@pillar/config";
import { prisma } from "@pillar/database";
import { buildApp } from "../server.js";

describe("LLMCircuitBreaker Unit Tests", () => {
  let breaker: LLMCircuitBreaker;

  beforeEach(() => {
    breaker = new LLMCircuitBreaker({
      failureThreshold: 3,
      resetTimeoutMs: 500, // 500ms for fast testing
      halfOpenSuccessThreshold: 2,
    });
  });

  describe("Initial State & Normal Execution", () => {
    it("starts in CLOSED state with zero failures", () => {
      expect(breaker.getState()).toBe("CLOSED");
      expect(breaker.isAvailable()).toBe(true);

      const stats = breaker.getStats();
      expect(stats.state).toBe("CLOSED");
      expect(stats.failureCount).toBe(0);
      expect(stats.successCount).toBe(0);
      expect(stats.trippedCount).toBe(0);
    });

    it("executes operations successfully in CLOSED state and records successes", async () => {
      const result = await breaker.execute(async () => "analysis_complete");
      expect(result).toBe("analysis_complete");

      const stats = breaker.getStats();
      expect(stats.successCount).toBe(1);
      expect(stats.failureCount).toBe(0);
      expect(stats.lastSuccessTime).not.toBeNull();
    });
  });

  describe("Error Classification (isProviderOutageError)", () => {
    it("identifies HTTP 5xx errors as provider outages", () => {
      expect(
        isProviderOutageError({
          status: 500,
          message: "Internal Server Error",
        }),
      ).toBe(true);
      expect(
        isProviderOutageError({ statusCode: 502, message: "Bad Gateway" }),
      ).toBe(true);
      expect(
        isProviderOutageError({ status: 503, message: "Service Unavailable" }),
      ).toBe(true);
      expect(
        isProviderOutageError({ status: 504, message: "Gateway Timeout" }),
      ).toBe(true);
    });

    it("identifies HTTP 429 rate limit errors as provider outages", () => {
      expect(
        isProviderOutageError({ status: 429, message: "Rate limit exceeded" }),
      ).toBe(true);
    });

    it("identifies connection and network failures as provider outages", () => {
      expect(
        isProviderOutageError(new Error("connect ECONNREFUSED 127.0.0.1:443")),
      ).toBe(true);
      expect(
        isProviderOutageError(
          new Error("getaddrinfo ENOTFOUND generativelanguage.googleapis.com"),
        ),
      ).toBe(true);
      expect(isProviderOutageError(new Error("fetch failed"))).toBe(true);
      expect(isProviderOutageError(new Error("ETIMEDOUT"))).toBe(true);
    });

    it("identifies model timeouts and AbortErrors as provider outages", () => {
      const abortErr = new Error("The operation was aborted");
      abortErr.name = "AbortError";
      expect(isProviderOutageError(abortErr)).toBe(true);

      const timeoutErr = new Error("LLM request timed out after 30000ms");
      timeoutErr.name = "TimeoutError";
      expect(isProviderOutageError(timeoutErr)).toBe(true);
    });

    it("does NOT classify guardrail or client validation errors as provider outages", () => {
      expect(
        isProviderOutageError(
          new Error("Guardrail Validation Failed: untrusted prompt"),
        ),
      ).toBe(false);
      expect(
        isProviderOutageError(new Error("Prompt injection attempt detected")),
      ).toBe(false);

      const zodErr = new Error("Zod validation failed");
      zodErr.name = "ZodError";
      expect(isProviderOutageError(zodErr)).toBe(false);

      expect(
        isProviderOutageError({
          status: 400,
          message: "Bad Request: missing projectId",
        }),
      ).toBe(false);
      expect(
        isProviderOutageError({ status: 401, message: "Unauthorized token" }),
      ).toBe(false);
    });
  });

  describe("Tripping Circuit to OPEN", () => {
    it("trips from CLOSED to OPEN when consecutive failures reach threshold", async () => {
      const providerError = new Error(
        "503 Service Unavailable: upstream overloaded",
      );

      // Failure 1
      await expect(
        breaker.execute(async () => {
          throw providerError;
        }),
      ).rejects.toThrow();
      expect(breaker.getState()).toBe("CLOSED");

      // Failure 2
      await expect(
        breaker.execute(async () => {
          throw providerError;
        }),
      ).rejects.toThrow();
      expect(breaker.getState()).toBe("CLOSED");

      // Failure 3 (Threshold reached!)
      await expect(
        breaker.execute(async () => {
          throw providerError;
        }),
      ).rejects.toThrow();
      expect(breaker.getState()).toBe("OPEN");
      expect(breaker.isAvailable()).toBe(false);

      const stats = breaker.getStats();
      expect(stats.trippedCount).toBe(1);
      expect(stats.consecutiveFailures).toBe(3);
      expect(stats.nextAttemptTime).toBeGreaterThan(Date.now());
    });

    it("fails fast immediately without calling underlying function when OPEN", async () => {
      breaker.trip("Simulated outage");
      expect(breaker.getState()).toBe("OPEN");

      const spyFn = vi.fn().mockResolvedValue("never_called");

      await expect(breaker.execute(spyFn)).rejects.toThrow(
        CircuitBreakerOpenError,
      );
      expect(spyFn).not.toHaveBeenCalled();
    });

    it("does not trip when failures are guardrail or non-provider errors", async () => {
      const guardrailErr = new Error("Guardrail Validation Failed: text empty");

      for (let i = 0; i < 5; i++) {
        await expect(
          breaker.execute(async () => {
            throw guardrailErr;
          }),
        ).rejects.toThrow();
      }

      expect(breaker.getState()).toBe("CLOSED");
      expect(breaker.getStats().failureCount).toBe(0);
    });
  });

  describe("Recovery: HALF_OPEN & Closing Circuit", () => {
    it("transitions to HALF_OPEN after cooldown expires and closes on consecutive successes", async () => {
      breaker.trip("Simulated outage");
      expect(breaker.getState()).toBe("OPEN");

      // Wait for resetTimeoutMs (500ms in test)
      await new Promise((resolve) => setTimeout(resolve, 550));

      expect(breaker.getState()).toBe("HALF_OPEN");
      expect(breaker.isAvailable()).toBe(true);

      // Probe success 1
      await breaker.execute(async () => "probe_1_ok");
      expect(breaker.getState()).toBe("HALF_OPEN"); // Needs 2 successes

      // Probe success 2 -> should transition back to CLOSED!
      await breaker.execute(async () => "probe_2_ok");
      expect(breaker.getState()).toBe("CLOSED");
      expect(breaker.getStats().consecutiveFailures).toBe(0);
    });

    it("trips back to OPEN if a probe fails during HALF_OPEN", async () => {
      breaker.trip("Simulated outage");
      await new Promise((resolve) => setTimeout(resolve, 550));

      expect(breaker.getState()).toBe("HALF_OPEN");

      // Probe fails
      const providerError = new Error("502 Bad Gateway");
      await expect(
        breaker.execute(async () => {
          throw providerError;
        }),
      ).rejects.toThrow();

      expect(breaker.getState()).toBe("OPEN");
      expect(breaker.getStats().trippedCount).toBe(2);
    });

    it("allows manual reset to CLOSED state", () => {
      breaker.trip();
      expect(breaker.getState()).toBe("OPEN");

      breaker.reset();
      expect(breaker.getState()).toBe("CLOSED");
      expect(breaker.getStats().failureCount).toBe(0);
      expect(breaker.getStats().consecutiveFailures).toBe(0);
    });
  });

  describe("End-to-End System Integrations", () => {
    beforeEach(() => {
      vi.spyOn(prisma, "$queryRaw").mockResolvedValue([{ 1: 1 }]);
      vi.spyOn(prisma.pillarAIRunLog, "create").mockResolvedValue({
        id: "run_test_cb_1",
      } as unknown as Awaited<ReturnType<typeof prisma.pillarAIRunLog.create>>);
    });

    afterEach(() => {
      llmCircuitBreaker.reset();
      vi.restoreAllMocks();
    });

    it("GET /health exposes circuit breaker stats in system health payload", async () => {
      const app = await buildApp();

      llmCircuitBreaker.reset();
      const resClosed = await app.inject({ method: "GET", url: "/health" });
      expect(resClosed.statusCode).toBe(200);

      const bodyClosed = JSON.parse(resClosed.body);
      expect(bodyClosed.status).toBe("ok");
      expect(bodyClosed.circuitBreaker).toBeDefined();
      expect(bodyClosed.circuitBreaker.state).toBe("CLOSED");
      expect(bodyClosed.circuitBreaker.failureCount).toBe(0);

      // Now simulate circuit tripped to OPEN
      llmCircuitBreaker.trip("Simulated outage for health check test");
      const resOpen = await app.inject({ method: "GET", url: "/health" });
      expect(resOpen.statusCode).toBe(200);

      const bodyOpen = JSON.parse(resOpen.body);
      expect(bodyOpen.circuitBreaker.state).toBe("OPEN");
      expect(bodyOpen.circuitBreaker.trippedCount).toBeGreaterThan(0);

      await app.close();
    }, 10000);

    it("POST /chat fails fast with 503 LLM_CIRCUIT_OPEN when circuit breaker is tripped", async () => {
      const runLogSpy = vi
        .spyOn(prisma.pillarAIRunLog, "create")
        .mockResolvedValue({ id: "run_test_cb_1" } as unknown as Awaited<
          ReturnType<typeof prisma.pillarAIRunLog.create>
        >);

      const app = await buildApp();
      llmCircuitBreaker.trip("Simulated Gemini API outage");

      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: {
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": "11111111-1111-1111-1111-111111111111",
        },
        payload: {
          tenantId: "11111111-1111-1111-1111-111111111111",
          projectId: "22222222-2222-2222-2222-222222222222",
          message: "What is the project budget status?",
        },
      });

      expect(response.statusCode).toBe(503);
      const data = JSON.parse(response.body);
      expect(data.code).toBe("LLM_CIRCUIT_OPEN");
      expect(data.error).toBe("Service Unavailable");
      expect(data.message).toContain("LLM Provider Circuit Breaker is OPEN");
      expect(data.circuitBreaker.state).toBe("OPEN");

      expect(runLogSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: "circuit_breaker_open",
            durationMs: 0,
          }),
        }),
      );

      await app.close();
    });

    it("POST /chat streaming emits SSE error event and terminates when circuit breaker is tripped", async () => {
      vi.spyOn(prisma.pillarAIRunLog, "create").mockResolvedValue({
        id: "run_stream_cb",
      } as unknown as Awaited<ReturnType<typeof prisma.pillarAIRunLog.create>>);

      const app = await buildApp();
      llmCircuitBreaker.trip("Simulated upstream 503 outage");

      const response = await app.inject({
        method: "POST",
        url: "/chat",
        headers: {
          Accept: "text/event-stream",
          "x-api-key": pillarAIConfig.serviceKey,
          "x-tenant-id": "11111111-1111-1111-1111-111111111111",
        },
        payload: {
          tenantId: "11111111-1111-1111-1111-111111111111",
          projectId: "22222222-2222-2222-2222-222222222222",
          message: "Analyze foundation concrete delay",
          stream: true,
        },
      });

      expect(response.headers["content-type"]).toContain("text/event-stream");
      expect(response.body).toContain("LLM_CIRCUIT_OPEN");
      expect(response.body).toContain('"circuitOpen":true');
      expect(response.body).toContain("data: [DONE]");

      await app.close();
    });

    it("generateEmbeddings fails fast with CircuitBreakerOpenError when circuit is tripped", async () => {
      const { generateEmbeddings } =
        await import("../domain/embedding.service.js");

      vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true } as Response);
      llmCircuitBreaker.trip("Simulated text-embedding-004 outage");

      await expect(
        generateEmbeddings(["Sample text chunk for RAG indexing"]),
      ).rejects.toThrow(CircuitBreakerOpenError);
    });

    it("verifies circuit breaker state transitions and isolation across components", async () => {
      expect(llmCircuitBreaker.isAvailable()).toBe(true);

      llmCircuitBreaker.trip("Integration circuit trip test");
      expect(llmCircuitBreaker.isAvailable()).toBe(false);

      const stats = llmCircuitBreaker.getStats();
      expect(stats.state).toBe("OPEN");
      expect(stats.trippedCount).toBeGreaterThan(0);

      // Verify execute throws CircuitBreakerOpenError immediately
      await expect(
        llmCircuitBreaker.execute(async () => "unreachable"),
      ).rejects.toThrow(CircuitBreakerOpenError);

      llmCircuitBreaker.reset();
      expect(llmCircuitBreaker.isAvailable()).toBe(true);
      expect(llmCircuitBreaker.getState()).toBe("CLOSED");
    });
  });
});
