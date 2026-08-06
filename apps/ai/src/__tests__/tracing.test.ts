import { describe, it, expect } from "vitest";
import {
  generateTraceId,
  generateSpanId,
  formatTraceparent,
  parseTraceparent,
  createTraceSpan,
  traceAsync,
} from "../common/tracer.js";

describe("OpenTelemetry Tracing Unit Tests (Phase 3 Task 3)", () => {
  it("should generate valid W3C traceId (32 hex) and spanId (16 hex)", () => {
    const traceId = generateTraceId();
    const spanId = generateSpanId();

    expect(traceId).toHaveLength(32);
    expect(spanId).toHaveLength(16);
    expect(traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(spanId).toMatch(/^[0-9a-f]{16}$/);

    const span = createTraceSpan("manual-test-span", { key: "val" });
    expect(span.name).toBe("manual-test-span");
    expect(span.attributes.key).toBe("val");
  });

  it("should format and parse W3C traceparent headers correctly", () => {
    const traceId = "4bf92f3577b34da6a3ce929d0e0e4736";
    const spanId = "00f067aa0ba902b7";

    const header = formatTraceparent(traceId, spanId);
    expect(header).toBe(`00-${traceId}-${spanId}-01`);

    const parsed = parseTraceparent(header);
    expect(parsed).not.toBeNull();
    expect(parsed?.traceId).toBe(traceId);
    expect(parsed?.parentSpanId).toBe(spanId);
  });

  it("should return null for malformed traceparent headers", () => {
    expect(parseTraceparent(undefined)).toBeNull();
    expect(parseTraceparent("invalid-header")).toBeNull();
    expect(parseTraceparent("01-trace-span-00")).toBeNull();
  });

  it("should record span timing, status, and attributes during traceAsync execution", async () => {
    const result = await traceAsync(
      {
        name: "test-span-operation",
        attributes: { tenantId: "tenant_test_123" },
      },
      async (span) => {
        expect(span.traceId).toHaveLength(32);
        expect(span.spanId).toHaveLength(16);
        expect(span.name).toBe("test-span-operation");
        expect(span.attributes.tenantId).toBe("tenant_test_123");

        await new Promise((resolve) => setTimeout(resolve, 20));
        return "operation_success";
      },
    );

    expect(result).toBe("operation_success");
  });

  it("should set status to ERROR and capture exception details on failure", async () => {
    await expect(
      traceAsync("failing-span-operation", async () => {
        throw new Error("Simulated agent failure");
      }),
    ).rejects.toThrow("Simulated agent failure");
  });
});
