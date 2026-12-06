import { describe, it, expect } from "vitest";
import {
  deriveLegacyPillarAIServiceKey,
  envSchema,
  resolvePillarAIServiceKey,
} from "@pillar/config";
import {
  shouldStartPillarAIServer,
  shouldStartPillarAIWorker,
  validatePillarAISecurityConfig,
} from "../common/startup-guard.js";

describe("AI Service Startup Guards", () => {
  const strongJwtSecret =
    "super-secure-production-jwt-secret-key-min-64-chars-abcdef123456";
  const distinctServiceKey =
    "c4e8a91b2d3f4e5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a";

  it("shouldStartPillarAIServer returns false when enabled is false", () => {
    const shouldStart = shouldStartPillarAIServer(false);
    expect(shouldStart).toBe(false);
  });

  it("shouldStartPillarAIServer returns true when enabled is true", () => {
    const shouldStart = shouldStartPillarAIServer(true);
    expect(shouldStart).toBe(true);
  });

  it("shouldStartPillarAIWorker returns false when enabled is false", () => {
    const shouldStart = shouldStartPillarAIWorker(false);
    expect(shouldStart).toBe(false);
  });

  it("shouldStartPillarAIWorker returns true when enabled is true", () => {
    const shouldStart = shouldStartPillarAIWorker(true);
    expect(shouldStart).toBe(true);
  });

  describe("SEC-06: Production & Staging M2M Service Key Enforcement", () => {
    it("never derives deterministic fallback PILLAR_AI_SERVICE_KEY from JWT_SECRET in production or staging", () => {
      expect(
        resolvePillarAIServiceKey({
          NODE_ENV: "production",
          JWT_SECRET: strongJwtSecret,
          PILLAR_AI_SERVICE_KEY: undefined,
        }),
      ).toBe("");

      expect(
        resolvePillarAIServiceKey({
          NODE_ENV: "staging",
          JWT_SECRET: strongJwtSecret,
          PILLAR_AI_SERVICE_KEY: "",
        }),
      ).toBe("");

      expect(
        resolvePillarAIServiceKey({
          NODE_ENV: "development",
          JWT_SECRET: strongJwtSecret,
          PILLAR_AI_SERVICE_KEY: undefined,
        }),
      ).toBe(deriveLegacyPillarAIServiceKey(strongJwtSecret));
    });

    it("rejects envSchema validation in production/staging when PILLAR_AI_ENABLED=true without explicit PILLAR_AI_SERVICE_KEY or with JWT-derived key", () => {
      const baseProdEnv = {
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@postgres:5432/pillar",
        REDIS_URL: "redis://redis:6379",
        JWT_SECRET: strongJwtSecret,
        COOKIE_SECRET: "distinct-cookie-secret-for-production-min-32-chars",
        ENCRYPTION_KEY:
          "2fd1f1027d66eb81875521ded6a7d4334441d59e2d0108e32285941466282f34",
        S3_BUCKET: "pillar-prod-storage",
        PILLAR_AI_ENABLED: "true",
      };

      const missingRes = envSchema.safeParse(baseProdEnv);
      expect(missingRes.success).toBe(false);

      const derivedRes = envSchema.safeParse({
        ...baseProdEnv,
        PILLAR_AI_SERVICE_KEY: deriveLegacyPillarAIServiceKey(strongJwtSecret),
      });
      expect(derivedRes.success).toBe(false);

      const validRes = envSchema.safeParse({
        ...baseProdEnv,
        PILLAR_AI_SERVICE_KEY: distinctServiceKey,
      });
      expect(validRes.success).toBe(true);
    });

    it("refuses server and worker startup in production/staging when PILLAR_AI_SERVICE_KEY is missing or JWT-derived", () => {
      expect(() =>
        shouldStartPillarAIServer(true, {
          nodeEnv: "production",
          serviceKey: "",
          jwtSecret: strongJwtSecret,
        }),
      ).toThrow(/PILLAR_AI_SERVICE_KEY must be explicitly configured/);

      expect(() =>
        shouldStartPillarAIWorker(true, {
          nodeEnv: "staging",
          serviceKey: deriveLegacyPillarAIServiceKey(strongJwtSecret),
          jwtSecret: strongJwtSecret,
        }),
      ).toThrow(/deterministic key derived from JWT_SECRET/);

      expect(() =>
        validatePillarAISecurityConfig({
          enabled: true,
          nodeEnv: "production",
          serviceKey: strongJwtSecret,
          jwtSecret: strongJwtSecret,
        }),
      ).toThrow(/must not reuse JWT_SECRET/);

      expect(
        shouldStartPillarAIServer(true, {
          nodeEnv: "production",
          serviceKey: distinctServiceKey,
          jwtSecret: strongJwtSecret,
        }),
      ).toBe(true);
    });
  });
});
