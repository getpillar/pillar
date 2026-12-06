import { describe, it, expect } from "vitest";
import { envSchema } from "@pillar/config";
import { encryptField, decryptField } from "@pillar/database";

describe("PROD-001: Encryption Key & Config Validation", () => {
  const VALID_KEY =
    "2fd1f1027d66eb81875521ded6a7d4334441d59e2d0108e32285941466282f34";
  const ALL_ZEROS_KEY =
    "0000000000000000000000000000000000000000000000000000000000000000";
  const REPEATING_KEY =
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

  const BASE_PROD_ENV = {
    NODE_ENV: "production",
    JWT_SECRET: "super-secure-production-jwt-secret-key-12345",
    COOKIE_SECRET: "distinct-cookie-secret-for-production-min-32-chars",
    DATABASE_URL: "postgresql://user:pass@localhost:5432/pillar_prod",
    REDIS_URL: "redis://localhost:6379",
    S3_BUCKET: "pillar-prod-storage",
  };

  describe("Environment Schema Validation", () => {
    it("should accept a cryptographically secure 64-char hex key in production", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        ENCRYPTION_KEY: VALID_KEY,
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.ENCRYPTION_KEY).toBe(VALID_KEY);
      }
    });

    it("should reject an all-zeros encryption key in production", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        ENCRYPTION_KEY: ALL_ZEROS_KEY,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const issues = result.error.issues;
        const keyIssue = issues.find((i) => i.path.includes("ENCRYPTION_KEY"));
        expect(keyIssue).toBeDefined();
        expect(keyIssue?.message).toContain(
          "all-zeros or repeating placeholder",
        );
      }
    });

    it("should reject a repeating character placeholder key in production", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
        ENCRYPTION_KEY: REPEATING_KEY,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const issues = result.error.issues;
        const keyIssue = issues.find((i) => i.path.includes("ENCRYPTION_KEY"));
        expect(keyIssue).toBeDefined();
        expect(keyIssue?.message).toContain(
          "all-zeros or repeating placeholder",
        );
      }
    });

    it("should require ENCRYPTION_KEY in production mode", () => {
      const result = envSchema.safeParse({
        ...BASE_PROD_ENV,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        const issues = result.error.issues;
        const keyIssue = issues.find((i) => i.path.includes("ENCRYPTION_KEY"));
        expect(keyIssue).toBeDefined();
        expect(keyIssue?.message).toContain(
          "ENCRYPTION_KEY is required in production",
        );
      }
    });

    it("should reject an encryption key that is not 64 hex characters", () => {
      const shortKeyResult = envSchema.safeParse({
        ...BASE_PROD_ENV,
        ENCRYPTION_KEY: "deadbeef",
      });
      expect(shortKeyResult.success).toBe(false);

      const nonHexResult = envSchema.safeParse({
        ...BASE_PROD_ENV,
        ENCRYPTION_KEY:
          "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz",
      });
      expect(nonHexResult.success).toBe(false);
    });

    it("should allow development mode with a valid key", () => {
      const devResult = envSchema.safeParse({
        NODE_ENV: "development",
        JWT_SECRET: "dev-secret",
        ENCRYPTION_KEY: VALID_KEY,
      });
      expect(devResult.success).toBe(true);
    });
  });

  describe("Cryptographic Operations (AES-256-GCM)", () => {
    it("should correctly encrypt and decrypt a sensitive string", () => {
      const sensitiveData = JSON.stringify({
        clientId: "client-abc-123",
        clientSecret: "sec_999888777",
        accessToken: "eyJh...oauth_token",
      });

      const encrypted = encryptField(sensitiveData);
      expect(encrypted).not.toBe(sensitiveData);
      expect(encrypted.startsWith("aes256gcm:")).toBe(true);

      const parts = encrypted.slice("aes256gcm:".length).split(":");
      expect(parts).toHaveLength(4);
      const [keyVersion, iv, authTag, cipherText] = parts;
      expect(keyVersion).toMatch(/^v\d+$/);
      expect(iv).toBeDefined();
      expect(authTag).toBeDefined();
      expect(cipherText).toBeDefined();
      expect(iv!).toHaveLength(24); // 12 bytes = 24 hex chars
      expect(authTag!).toHaveLength(32); // 16 bytes = 32 hex chars
      expect(cipherText!.length).toBeGreaterThan(0);

      const decrypted = decryptField(encrypted);
      expect(decrypted).toBe(sensitiveData);
      expect(JSON.parse(decrypted)).toEqual({
        clientId: "client-abc-123",
        clientSecret: "sec_999888777",
        accessToken: "eyJh...oauth_token",
      });
    });

    it("should not re-encrypt an already encrypted string (idempotent)", () => {
      const plain = "webhook-secret-token";
      const encrypted = encryptField(plain);
      const secondEncryption = encryptField(encrypted);

      expect(secondEncryption).toBe(encrypted);
    });

    it("should return plaintext untouched if decrypting an unencrypted string (fallback)", () => {
      const legacyPlain = "unencrypted-legacy-string";
      const decrypted = decryptField(legacyPlain);

      expect(decrypted).toBe(legacyPlain);
    });

    it("should fail gracefully or throw on tampered ciphertext", () => {
      const encrypted = encryptField("tamper-proof-value");
      const parts = encrypted.split(":");
      // Format: aes256gcm:<version>:<iv>:<authTag>:<cipherText> — tamper the authTag (index 3)
      if (parts[3]) {
        parts[3] = (parts[3][0] === "a" ? "b" : "a") + parts[3].slice(1);
      }
      const tampered = parts.join(":");

      expect(() => decryptField(tampered)).toThrow();
    });
  });
});
