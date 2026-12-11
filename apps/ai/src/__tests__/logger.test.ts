import { describe, it, expect } from "vitest";
import pino from "pino";
import { Writable } from "node:stream";
import { getServiceLoggerOptions, traceContext } from "@pillar/config";
import { resolveLogLevel as resolveAiLogLevel } from "../common/logger.js";

describe("OBS-01: PillarAI Log Level Resolution & Redaction", () => {
  it("should default to 'info' in production mode when no LOG_LEVEL is specified", () => {
    const aiLevel = resolveAiLogLevel({ isProd: true, isTest: false });
    expect(aiLevel).toBe("info");
  });

  it("should default to 'silent' in test mode to keep test runner output clean", () => {
    const aiLevel = resolveAiLogLevel({ isTest: true, isProd: false });
    expect(aiLevel).toBe("silent");
  });

  it("should default to 'info' in development and staging when no LOG_LEVEL is specified", () => {
    const aiLevel = resolveAiLogLevel({ isTest: false, isProd: false });
    expect(aiLevel).toBe("info");
  });

  it("should prioritize explicit LOG_LEVEL over environment defaults", () => {
    const testCases = [
      { input: "debug", expected: "debug" },
      { input: "DEBUG", expected: "debug" },
      { input: "trace", expected: "trace" },
      { input: "warn", expected: "warn" },
      { input: "error", expected: "error" },
      { input: "info", expected: "info" },
      { input: "silent", expected: "silent" },
    ];

    for (const { input, expected } of testCases) {
      expect(
        resolveAiLogLevel({ envLogLevel: input, isProd: true, isTest: false }),
      ).toBe(expected);
    }
  });

  it("should safely fall back to environment default when an invalid LOG_LEVEL is passed", () => {
    const aiLevelProd = resolveAiLogLevel({
      envLogLevel: "invalid_level",
      isProd: true,
      isTest: false,
    });
    expect(aiLevelProd).toBe("info");

    const aiLevelDev = resolveAiLogLevel({
      envLogLevel: "invalid_level",
      isProd: false,
      isTest: false,
    });
    expect(aiLevelDev).toBe("info");
  });

  it("should redact sensitive headers and correlate logs with active trace context", () => {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(chunk.toString());
        callback();
      },
    });
    const opts = getServiceLoggerOptions("pillar-ai", {
      level: "info",
      isTest: false,
      isProd: true,
    });
    const testLogger = pino({ ...opts, transport: undefined }, stream);

    traceContext.run(
      {
        traceId: "11112222333344445555666677778888",
        spanId: "aaaabbbbccccdddd",
        reqId: "ai-req-1",
        sampled: true,
      },
      () => {
        testLogger.info(
          {
            req: {
              headers: {
                authorization: "Bearer secret",
                "x-api-key": "key-123",
              },
            },
            body: { apiKey: "openai-secret" },
          },
          "AI request received",
        );
      },
    );

    const parsed = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(parsed.traceId).toBe("11112222333344445555666677778888");
    expect(parsed.spanId).toBe("aaaabbbbccccdddd");
    expect(
      (parsed.req as { headers: Record<string, unknown> }).headers
        .authorization,
    ).toBe("[REDACTED]");
    expect(
      (parsed.req as { headers: Record<string, unknown> }).headers["x-api-key"],
    ).toBe("[REDACTED]");
    expect((parsed.body as Record<string, unknown>).apiKey).toBe("[REDACTED]");
  });
});
