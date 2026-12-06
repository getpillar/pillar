import { describe, it, expect } from "vitest";
import { envSchema } from "@pillar/config";

describe("PROD-002: JWT Secret Production Strength & Placeholder Validation", () => {
  const VALID_JWT_SECRET =
    "a6b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9";
  const VALID_COOKIE_SECRET =
    "f1e2d3c4b5a60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90";
  const VALID_ENCRYPTION_KEY =
    "2fd1f1027d66eb81875521ded6a7d4334441d59e2d0108e32285941466282f34";

  const BASE_PROD_ENV = {
    NODE_ENV: "production",
    JWT_SECRET: VALID_JWT_SECRET,
    COOKIE_SECRET: VALID_COOKIE_SECRET,
    DATABASE_URL: "postgresql://user:pass@localhost:5432/pillar_prod",
    REDIS_URL: "redis://localhost:6379",
    ENCRYPTION_KEY: VALID_ENCRYPTION_KEY,
    S3_BUCKET: "pillar-prod-storage",
  };

  describe("Production Mode Validation", () => {
    it("should accept a strong >= 32 character random JWT_SECRET in production", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        JWT_SECRET: VALID_JWT_SECRET,
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.JWT_SECRET).toBe(VALID_JWT_SECRET);
      }
    });

    it("should reject JWT_SECRET shorter than 32 characters in production", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        JWT_SECRET: "short-secret-key-too-brief",
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const jwtIssue = result.error.issues.find((i) =>
          i.path.includes("JWT_SECRET"),
        );
        expect(jwtIssue).toBeDefined();
        expect(jwtIssue?.message).toContain(
          "JWT_SECRET must be at least 32 characters in production and staging",
        );
      }
    });

    it("should reject placeholder 'change-in-production' secrets even if >= 32 chars", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        JWT_SECRET: "my-super-secret-jwt-key-please-change-in-production-now",
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const jwtIssue = result.error.issues.find((i) =>
          i.path.includes("JWT_SECRET"),
        );
        expect(jwtIssue).toBeDefined();
        expect(jwtIssue?.message).toContain(
          "cannot use placeholder, default, or repeating values",
        );
      }
    });

    it("should reject 'development-secret' placeholder in production", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        JWT_SECRET:
          "development-secret-change-in-production-for-local-testing-only",
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const jwtIssue = result.error.issues.find((i) =>
          i.path.includes("JWT_SECRET"),
        );
        expect(jwtIssue).toBeDefined();
        expect(jwtIssue?.message).toContain(
          "cannot use placeholder, default, or repeating values",
        );
      }
    });

    it("should reject 'your-jwt-secret' placeholder in production", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        JWT_SECRET:
          "your-jwt-secret-that-is-long-enough-to-pass-length-checks-12345",
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const jwtIssue = result.error.issues.find((i) =>
          i.path.includes("JWT_SECRET"),
        );
        expect(jwtIssue).toBeDefined();
        expect(jwtIssue?.message).toContain(
          "cannot use placeholder, default, or repeating values",
        );
      }
    });

    it("should reject repeating character strings in production", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        JWT_SECRET: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const jwtIssue = result.error.issues.find((i) =>
          i.path.includes("JWT_SECRET"),
        );
        expect(jwtIssue).toBeDefined();
        expect(jwtIssue?.message).toContain(
          "cannot use placeholder, default, or repeating values",
        );
      }
    });
  });

  describe("Development and Test Mode Flexibility", () => {
    it("should allow short JWT_SECRET in development mode", () => {
      const result = envSchema.safeParse({
        NODE_ENV: "development",
        JWT_SECRET: "dev-secret",
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.JWT_SECRET).toBe("dev-secret");
      }
    });

    it("should allow placeholder JWT_SECRET in development mode", () => {
      const result = envSchema.safeParse({
        NODE_ENV: "development",
        JWT_SECRET: "development-secret-change-in-production",
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.JWT_SECRET).toBe(
          "development-secret-change-in-production",
        );
      }
    });
  });
});
