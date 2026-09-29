import { describe, it, expect } from "vitest";
import { resolveLogLevel as resolveAiLogLevel } from "../common/logger.js";

describe("OBS-1: PillarAI Log Level Resolution", () => {
  it("should default to 'warn' in production mode when no LOG_LEVEL is specified", () => {
    const aiLevel = resolveAiLogLevel({ isProd: true, isTest: false });
    expect(aiLevel).toBe("warn");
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
    expect(aiLevelProd).toBe("warn");

    const aiLevelDev = resolveAiLogLevel({
      envLogLevel: "invalid_level",
      isProd: false,
      isTest: false,
    });
    expect(aiLevelDev).toBe("info");
  });
});
