import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import crypto from "node:crypto";

const KEY_V1 = "11".repeat(32);
const KEY_V2 = "22".repeat(32);

describe("Encryption Key Versioning & Rotation (SEC-09)", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("encrypts with CRYPTO_KEY_VERSION prefix and decrypts legacy + previous versioned ciphertexts", async () => {
    // 1. Encrypt under v1 (legacy unversioned + v1 versioned)
    vi.stubEnv("ENCRYPTION_KEY", KEY_V1);
    vi.stubEnv("CRYPTO_KEY_VERSION", "v1");
    vi.stubEnv("ENCRYPTION_KEYS_PREVIOUS", "");

    const dbV1 = await import("@pillar/database");
    const v1Cipher = dbV1.encryptField("quickbooks-secret-token");
    expect(v1Cipher.startsWith("aes256gcm:v1:")).toBe(true);
    expect(dbV1.isCurrentKeyVersion(v1Cipher)).toBe(true);
    expect(dbV1.decryptField(v1Cipher)).toBe("quickbooks-secret-token");

    // Also construct a legacy 3-part unversioned payload encrypted with KEY_V1
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(
      "aes-256-gcm",
      Buffer.from(KEY_V1, "hex"),
      iv,
    );
    let legacyCt = cipher.update("legacy-erp-secret", "utf8", "hex");
    legacyCt += cipher.final("hex");
    const legacyPayload = `aes256gcm:${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${legacyCt}`;

    // 2. Rotate active key to v2 while keeping v1 in ENCRYPTION_KEYS_PREVIOUS
    vi.resetModules();
    vi.stubEnv("ENCRYPTION_KEY", KEY_V2);
    vi.stubEnv("CRYPTO_KEY_VERSION", "v2");
    vi.stubEnv("ENCRYPTION_KEYS_PREVIOUS", `v1:${KEY_V1}`);

    const dbV2 = await import("@pillar/database");
    expect(dbV2.isCurrentKeyVersion(v1Cipher)).toBe(false);
    expect(dbV2.isCurrentKeyVersion(legacyPayload)).toBe(false);

    // Can decrypt both v1 versioned and legacy 3-part payloads
    expect(dbV2.decryptField(v1Cipher)).toBe("quickbooks-secret-token");
    expect(dbV2.decryptField(legacyPayload)).toBe("legacy-erp-secret");

    // Rotate both to v2
    const rotatedFromV1 = dbV2.rotateEncryptedField(v1Cipher);
    const rotatedFromLegacy = dbV2.rotateEncryptedField(legacyPayload);

    expect(rotatedFromV1.startsWith("aes256gcm:v2:")).toBe(true);
    expect(rotatedFromLegacy.startsWith("aes256gcm:v2:")).toBe(true);
    expect(dbV2.isCurrentKeyVersion(rotatedFromV1)).toBe(true);
    expect(dbV2.decryptField(rotatedFromV1)).toBe("quickbooks-secret-token");
    expect(dbV2.decryptField(rotatedFromLegacy)).toBe("legacy-erp-secret");

    // No-op when already on active key version
    expect(dbV2.rotateEncryptedField(rotatedFromV1)).toBe(rotatedFromV1);
  });

  it("throws a clear error when decrypting a version missing from keyring", async () => {
    vi.stubEnv("ENCRYPTION_KEY", KEY_V2);
    vi.stubEnv("CRYPTO_KEY_VERSION", "v2");
    vi.stubEnv("ENCRYPTION_KEYS_PREVIOUS", "");

    const dbV2 = await import("@pillar/database");
    expect(() =>
      dbV2.decryptField("aes256gcm:v1:00112233445566778899aabb:ccdd:eeff"),
    ).toThrow(/No encryption key configured for key version "v1"/);
  });
});
